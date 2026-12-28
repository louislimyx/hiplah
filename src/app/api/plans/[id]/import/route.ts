import { apiErrorResponse } from "@/lib/apiError";
import { fetchRowsInChunks } from "@/lib/data/chapters";
import { MAX_PLAN_DAYS, getOwnedPlan, getPlanContents, readJson } from "@/lib/plans";
import {
  type NormalizedPlanImport,
  normalizePlanImportValue,
  parsePlanImportText,
} from "@/lib/planImport";
import { createServiceClient } from "@/lib/supabase/service";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  const input = await readJson(request);
  if (!input || (input.mode !== "append" && input.mode !== "replace")) {
    return Response.json({ error: "Choose append or replace." }, { status: 400 });
  }
  if (JSON.stringify(input).length > 250_000) {
    return Response.json(
      { error: "This import is too large. Keep it under 250,000 characters." },
      { status: 413 },
    );
  }
  if (
    input.updateMetadata !== undefined &&
    typeof input.updateMetadata !== "boolean"
  ) {
    return Response.json(
      { error: "Update metadata must be true or false." },
      { status: 400 },
    );
  }
  const parsed =
    typeof input.rawText === "string"
      ? parsePlanImportText(input.rawText)
      : normalizePlanImportValue(input.importData);
  if (!parsed.ok) return Response.json({ error: parsed.error }, { status: 400 });
  const contents = await getPlanContents(owned.supabase, [owned.plan.id]);
  if (contents.error) {
    return apiErrorResponse("api/plans/[id]/import", contents.error, "Unable to load plan.", 500);
  }

  const nextDayOffset =
    input.mode === "append"
      ? contents.days.reduce(
          (max, day) => Math.max(max, day.day_number),
          0,
        )
      : 0;
  const nextSortOffset =
    input.mode === "append"
      ? contents.days.reduce(
          (max, day) => Math.max(max, day.sort_order + 1),
          0,
        )
      : 0;
  if (
    input.mode === "append" &&
    contents.days.length + parsed.data.days.length > MAX_PLAN_DAYS
  ) {
    return Response.json(
      {
        error: `This plan would exceed ${MAX_PLAN_DAYS} days. Choose Replace all days or import fewer days.`,
      },
      { status: 400 },
    );
  }

  const existingDayIds = contents.days.map((day) => day.id);
  try {
    const insertedDayIds = await insertImportedDays(
      owned.supabase,
      owned.plan.id,
      parsed.data,
      input.mode === "replace" ? MAX_PLAN_DAYS + 100 : nextDayOffset,
      input.mode === "replace" ? MAX_PLAN_DAYS + 100 : nextSortOffset,
    );
    if (input.mode === "replace") {
      if (existingDayIds.length > 0) {
        const { error: deleteError } = await owned.supabase
          .from("trip_plan_days")
          .delete()
          .in("id", existingDayIds)
          .eq("plan_id", owned.plan.id);
        if (deleteError) throw new Error(deleteError.message);
      }
      for (const [index, dayId] of insertedDayIds.entries()) {
        const { error: reorderError } = await owned.supabase
          .from("trip_plan_days")
          .update({
            day_number: index + 1,
            sort_order: index,
            updated_at: new Date().toISOString(),
          })
          .eq("id", dayId)
          .eq("plan_id", owned.plan.id);
        if (reorderError) throw new Error(reorderError.message);
      }
    }
  } catch (error) {
    return apiErrorResponse("api/plans/[id]/import", error, "Unable to import days.", 500);
  }

  if (input.updateMetadata === true) {
    const { error } = await owned.supabase
      .from("trip_plans")
      .update({
        title: parsed.data.title,
        country: parsed.data.country,
        start_date: parsed.data.start_date,
        end_date: parsed.data.end_date,
        updated_at: new Date().toISOString(),
      })
      .eq("id", owned.plan.id)
      .eq("owner_id", owned.user.id);
    if (error) return apiErrorResponse("api/plans/[id]/import", error, "Request failed. Please try again.", 500);
  }

  const refreshed = await loadOwnedDetail(
    owned.supabase,
    owned.plan.id,
    owned.user.id,
  );
  if (!refreshed) {
    return Response.json({ error: "Unable to reload imported plan." }, { status: 500 });
  }
  return Response.json(refreshed);
}

async function insertImportedDays(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  planId: string,
  data: NormalizedPlanImport,
  dayNumberOffset: number,
  sortOffset: number,
) {
  const { data: days, error } = await supabase
    .from("trip_plan_days")
    .insert(
      data.days.map((day, index) => ({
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
      })),
    )
    .select("id, sort_order")
    .order("sort_order", { ascending: true });
  if (error) throw new Error(error.message);
  const stops = data.days.flatMap((day, index) =>
    day.stops.map((stop, sortOrder) => ({
      plan_id: planId,
      day_id: days[index].id,
      sort_order: sortOrder,
      ...stop,
    })),
  );
  if (stops.length > 0) {
    const { error: stopError } = await supabase
      .from("trip_plan_stops")
      .insert(stops);
    if (stopError) {
      await supabase
        .from("trip_plan_days")
        .delete()
        .in("id", days.map((day) => day.id))
        .eq("plan_id", planId);
      throw new Error(stopError.message);
    }
  }
  return days.map((day) => day.id);
}

async function loadOwnedDetail(
  supabase: Awaited<ReturnType<typeof import("@/lib/supabase/server").createClient>>,
  planId: string,
  ownerId: string,
) {
  const { data: plan, error: planError } = await supabase
    .from("trip_plans")
    .select(
      "id, owner_id, chapter_id, title, country, start_date, end_date, share_token, show_on_chapter, companion_enabled, pin_version, created_at, updated_at",
    )
    .eq("id", planId)
    .eq("owner_id", ownerId)
    .maybeSingle();
  if (planError || !plan) return null;
  const contents = await getPlanContents(supabase, [planId]);
  if (contents.error) return null;
  const linkedSubchapterIds = contents.days
    .map((day) => day.linked_subchapter_id)
    .filter((value): value is string => Boolean(value));
  const [
    { data: linkedChapter },
    { count: linkedSubchapterCount },
    { data: linkedSubchapters },
    { data: photos },
    { data: chapters },
  ] = await Promise.all([
    plan.chapter_id
      ? supabase
          .from("chapters")
          .select("id, title, share_token, country, category, event_date, end_date")
          .eq("id", plan.chapter_id)
          .eq("owner_id", ownerId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    plan.chapter_id
      ? supabase
          .from("chapters")
          .select("id", { count: "exact", head: true })
          .eq("parent_chapter_id", plan.chapter_id)
          .eq("owner_id", ownerId)
      : Promise.resolve({ count: 0 }),
    linkedSubchapterIds.length
      ? supabase
          .from("chapters")
          .select("id, title, event_date, sort_order")
          .in("id", linkedSubchapterIds)
          .eq("owner_id", ownerId)
      : Promise.resolve({ data: [] }),
    linkedSubchapterIds.length
      ? fetchRowsInChunks<{ chapter_id: string }>(
          linkedSubchapterIds,
          (chunk, from, to) =>
            supabase
              .from("photos")
              .select("chapter_id", { count: "exact" })
              .in("chapter_id", chunk)
              .order("id", { ascending: true })
              .range(from, to),
        )
      : Promise.resolve({ data: [] as { chapter_id: string }[], error: null }),
    supabase
      .from("chapters")
      .select("id, title, share_token, country, category, event_date, end_date")
      .eq("owner_id", ownerId)
      .is("parent_chapter_id", null),
  ]);
  const { data: linkedPlans } = await supabase
    .from("trip_plans")
    .select("chapter_id")
    .eq("owner_id", ownerId)
    .not("chapter_id", "is", null);
  const unavailableIds = new Set(
    (linkedPlans ?? [])
      .map((item) => item.chapter_id)
      .filter((value): value is string => Boolean(value)),
  );
  const serviceSupabase = createServiceClient();
  const { data: companionAuth } = await serviceSupabase.rpc(
    "get_trip_plan_companion_auth",
    { p_share_token: plan.share_token },
  );
  return {
    plan: {
      ...plan,
      has_pin: Boolean(
        companionAuth?.[0]?.pin_hash && companionAuth?.[0]?.pin_salt,
      ),
      linked_chapter: linkedChapter
        ? {
            ...linkedChapter,
            subchapter_count: linkedSubchapterCount ?? 0,
          }
        : null,
    },
    days: contents.days.map((day) => {
      const linkedSub = day.linked_subchapter_id
        ? linkedSubchapters?.find(
            (chapter) => chapter.id === day.linked_subchapter_id,
          )
        : null;
      return {
        ...day,
        linked_subchapter: day.linked_subchapter_id
          ? {
              id: day.linked_subchapter_id,
              title: linkedSub?.title ?? "Subchapter",
              event_date: linkedSub?.event_date ?? null,
              sort_order: linkedSub?.sort_order ?? undefined,
              photo_count:
                photos?.filter(
                  (photo) => photo.chapter_id === day.linked_subchapter_id,
                ).length ?? 0,
            }
          : null,
      };
    }),
    stops: contents.stops,
    unlinkedChapters: (chapters ?? []).filter(
      (chapter) => !unavailableIds.has(chapter.id),
    ),
  };
}
