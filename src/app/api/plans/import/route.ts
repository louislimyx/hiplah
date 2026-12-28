import { apiErrorResponse } from "@/lib/apiError";
import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";
import { MAX_CHAPTERS_PER_USER } from "@/lib/quotas";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { getRegionForCountry } from "@/lib/taxonomy";
import {
  type NormalizedPlanImport,
  normalizePlanImportValue,
  parsePlanImportText,
} from "@/lib/planImport";
import {
  createShareToken,
  isUuid,
  PLAN_SELECT,
  readJson,
  syncPlanToLinkedChapter,
} from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 401 });
  const input = await readJson(request);
  if (!input) return Response.json({ error: "Invalid request body." }, { status: 400 });
  if (JSON.stringify(input).length > 250_000) {
    return Response.json(
      { error: "This import is too large. Keep it under 250,000 characters." },
      { status: 413 },
    );
  }

  const parsed =
    typeof input.rawText === "string"
      ? parsePlanImportText(input.rawText)
      : normalizePlanImportValue(input.importData);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  const data = parsed.data;
  const rawTitle =
    typeof input.titleOverride === "string"
      ? input.titleOverride.trim()
      : data.title;
  const title = rawTitle.slice(0, MAX_CHAPTER_TITLE_LENGTH);
  if (!title) {
    return Response.json({ error: "A plan title is required." }, { status: 400 });
  }
  const country =
    input.countryOverride === null
      ? null
      : typeof input.countryOverride === "string"
        ? input.countryOverride.trim() || null
        : data.country;
  if (country && country.length > 120) {
    return Response.json({ error: "Country is too long." }, { status: 400 });
  }
  if (
    input.show_on_chapter !== undefined &&
    typeof input.show_on_chapter !== "boolean"
  ) {
    return Response.json(
      { error: "Itinerary visibility must be true or false." },
      { status: 400 },
    );
  }

  let chapterId: string | null = null;
  let createdChapterId: string | null = null;
  if (input.chapterId !== undefined && input.chapterId !== null) {
    if (typeof input.chapterId !== "string" || !isUuid(input.chapterId)) {
      return Response.json({ error: "Invalid chapter ID." }, { status: 400 });
    }
    const { data: chapter, error } = await supabase
      .from("chapters")
      .select("id, parent_chapter_id")
      .eq("id", input.chapterId)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (error) return apiErrorResponse("api/plans/import", error, "Request failed. Please try again.", 500);
    if (!chapter || chapter.parent_chapter_id) {
      return Response.json(
        { error: "You can only link a top-level chapter you own." },
        { status: 403 },
      );
    }
    const { data: linkedPlan, error: linkedError } = await supabase
      .from("trip_plans")
      .select("id")
      .eq("chapter_id", chapter.id)
      .maybeSingle();
    if (linkedError) return apiErrorResponse("api/plans/import", linkedError, "Request failed. Please try again.", 500);
    if (linkedPlan) {
      return Response.json(
        { error: "That chapter already has a plan." },
        { status: 409 },
      );
    }
    chapterId = chapter.id;
  } else if (input.createLinkedChapter === true) {
    let usage;
    try {
      usage = await getUserQuotaUsage(supabase);
    } catch (error) {
      return apiErrorResponse("api/plans/import", error, "Unable to load quota.", 500);
    }
    if (usage.topLevelChapterCount >= MAX_CHAPTERS_PER_USER) {
      return Response.json(
        {
          error: `You have reached the ${MAX_CHAPTERS_PER_USER}-chapter limit. Uncheck "Also create a photo chapter" to import this as a standalone plan.`,
        },
        { status: 400 },
      );
    }
    const { data: chapter, error } = await supabase
      .from("chapters")
      .insert({
        owner_id: user.id,
        title,
        country,
        region: getRegionForCountry(country),
        event_date: data.start_date,
        end_date: data.end_date,
        visibility: "shareable",
        allow_downloads: true,
        sort_order: usage.topLevelChapterCount,
      })
      .select("id")
      .single();
    if (error) return apiErrorResponse("api/plans/import", error, "Request failed. Please try again.", 500);
    chapterId = chapter.id;
    createdChapterId = chapter.id;
  } else if (
    input.createLinkedChapter !== undefined &&
    typeof input.createLinkedChapter !== "boolean"
  ) {
    return Response.json(
      { error: "Create linked chapter must be true or false." },
      { status: 400 },
    );
  }

  const { data: plan, error: planError } = await supabase
    .from("trip_plans")
    .insert({
      owner_id: user.id,
      chapter_id: chapterId,
      title,
      country,
      start_date: data.start_date,
      end_date: data.end_date,
      share_token: createShareToken(),
      show_on_chapter:
        Boolean(input.show_on_chapter) && Boolean(chapterId),
    })
    .select(PLAN_SELECT)
    .single();
  if (planError) {
    await cleanupImport(supabase, null, createdChapterId, user.id);
    return apiErrorResponse(
      "api/plans/import",
      planError,
      planError.code === "23505"
        ? "That chapter is already linked to another plan."
        : "Unable to create plan.",
      planError.code === "23505" ? 409 : 500,
    );
  }

  try {
    const { insertedStopCount } = await insertImportedDays(
      supabase,
      plan.id,
      data,
      0,
      0,
    );
    if (createdChapterId) {
      await syncPlanToLinkedChapter(supabase, user.id, plan.id);
    }
    return Response.json(
      {
        planId: plan.id,
        share_token: plan.share_token,
        dayCount: data.days.length,
        stopCount: insertedStopCount,
      },
      { status: 201 },
    );
  } catch (error) {
    await cleanupImport(supabase, plan.id, createdChapterId, user.id);
    return apiErrorResponse("api/plans/import", error, "Unable to import plan.", 500);
  }
}

type ImportClient = Awaited<ReturnType<typeof createClient>>;

async function insertImportedDays(
  supabase: ImportClient,
  planId: string,
  data: NormalizedPlanImport,
  dayNumberOffset: number,
  sortOffset: number,
) {
  const dayRows = data.days.map((day, index) => ({
    plan_id: planId,
    day_number: dayNumberOffset + index + 1,
    sort_order: sortOffset + index,
    plan_date: day.plan_date,
    title: day.title,
    summary: day.summary,
    night_area: day.night_area,
    stay_name: day.stay_name,
    stay_map_url: day.stay_map_url,
    stay_latitude: day.stay_latitude,
    stay_longitude: day.stay_longitude,
    transports: day.transports,
  }));
  const { data: insertedDays, error: dayError } = await supabase
    .from("trip_plan_days")
    .insert(dayRows)
    .select("id, sort_order")
    .order("sort_order", { ascending: true });
  if (dayError) throw new Error(dayError.message);

  const stopRows = data.days.flatMap((day, dayIndex) =>
    day.stops.map((stop, stopIndex) => ({
      plan_id: planId,
      day_id: insertedDays[dayIndex].id,
      sort_order: stopIndex,
      ...stop,
    })),
  );
  if (stopRows.length > 0) {
    const { error: stopError } = await supabase
      .from("trip_plan_stops")
      .insert(stopRows);
    if (stopError) throw new Error(stopError.message);
  }
  return { insertedStopCount: stopRows.length };
}

async function cleanupImport(
  supabase: ImportClient,
  planId: string | null,
  chapterId: string | null,
  ownerId: string,
) {
  if (planId) {
    await supabase.from("trip_plans").delete().eq("id", planId).eq("owner_id", ownerId);
  }
  if (chapterId) {
    await supabase.from("chapters").delete().eq("id", chapterId).eq("owner_id", ownerId);
  }
}
