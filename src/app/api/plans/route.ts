import { apiErrorResponse } from "@/lib/apiError";
import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";
import { getRegionForCountry } from "@/lib/taxonomy";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { MAX_CHAPTERS_PER_USER } from "@/lib/quotas";
import {
  buildPlanDays,
  createShareToken,
  DAY_SELECT,
  isUuid,
  parseOptionalText,
  parsePlanDates,
  parseRequiredText,
  PLAN_SELECT,
  readJson,
  syncPlanToLinkedChapter,
} from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 401 });

  const { data: plans, error } = await supabase
    .from("trip_plans")
    .select(PLAN_SELECT)
    .eq("owner_id", user.id)
    .order("start_date", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });
  if (error) return apiErrorResponse("api/plans", error, "Request failed. Please try again.", 500);

  const planRows = plans ?? [];
  const planIds = planRows.map((plan) => plan.id);
  const linkedIds = planRows
    .map((plan) => plan.chapter_id)
    .filter((value): value is string => Boolean(value));

  const [
    { data: dayRows, error: dayError },
    { data: chapters, error: chapterError },
  ] = await Promise.all([
    planIds.length
      ? supabase
          .from("trip_plan_days")
          .select("plan_id")
          .in("plan_id", planIds)
      : Promise.resolve({ data: [] as Array<{ plan_id: string }>, error: null }),
    linkedIds.length
      ? supabase
          .from("chapters")
          .select(
            "id, title, share_token, country, category, event_date, end_date",
          )
          .in("id", linkedIds)
          .eq("owner_id", user.id)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (dayError) {
    return apiErrorResponse("api/plans", dayError, "Unable to load plans.", 500);
  }
  if (chapterError) {
    return apiErrorResponse("api/plans", chapterError, "Request failed. Please try again.", 500);
  }
  const dayCountByPlan = new Map<string, number>();
  for (const row of dayRows ?? []) {
    dayCountByPlan.set(row.plan_id, (dayCountByPlan.get(row.plan_id) ?? 0) + 1);
  }
  return Response.json({
    plans: planRows.map((plan) => ({
      ...plan,
      day_count: dayCountByPlan.get(plan.id) ?? 0,
      linked_chapter:
        chapters?.find((chapter) => chapter.id === plan.chapter_id) ?? null,
    })),
  });
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 401 });
  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const title = parseRequiredText(input.title, "Title");
  if ("error" in title) return Response.json({ error: title.error }, { status: 400 });
  if (title.value.length > MAX_CHAPTER_TITLE_LENGTH) {
    return Response.json(
      { error: `Title must be ${MAX_CHAPTER_TITLE_LENGTH} characters or fewer.` },
      { status: 400 },
    );
  }
  const country = parseOptionalText(input.country, "Country");
  if ("error" in country) {
    return Response.json({ error: country.error }, { status: 400 });
  }
  const dates = parsePlanDates(
    input.startDate !== undefined ? input.startDate : input.start_date,
    input.endDate !== undefined ? input.endDate : input.end_date,
  );
  if ("error" in dates) return Response.json({ error: dates.error }, { status: 400 });
  if (
    (input.showOnChapter !== undefined &&
      typeof input.showOnChapter !== "boolean") ||
    (input.show_on_chapter !== undefined &&
      typeof input.show_on_chapter !== "boolean") ||
    (input.companionEnabled !== undefined &&
      typeof input.companionEnabled !== "boolean") ||
    (input.companion_enabled !== undefined &&
      typeof input.companion_enabled !== "boolean")
  ) {
    return Response.json(
      { error: "Plan settings must be true or false." },
      { status: 400 },
    );
  }
  if (
    input.createLinkedChapter !== undefined &&
    typeof input.createLinkedChapter !== "boolean"
  ) {
    return Response.json(
      { error: "Create linked chapter must be true or false." },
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
    if (error) return apiErrorResponse("api/plans", error, "Request failed. Please try again.", 500);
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
    if (linkedError) {
      return apiErrorResponse("api/plans", linkedError, "Request failed. Please try again.", 500);
    }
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
      return apiErrorResponse("api/plans", error, "Unable to load quota.", 500);
    }
    if (usage.topLevelChapterCount >= MAX_CHAPTERS_PER_USER) {
      return Response.json(
        {
          error: `You have reached the ${MAX_CHAPTERS_PER_USER}-chapter limit. Uncheck "Also create a photo chapter" to save this plan on its own.`,
        },
        { status: 400 },
      );
    }
    const { data: chapter, error } = await supabase
      .from("chapters")
      .insert({
        owner_id: user.id,
        title: title.value,
        country: country.value ?? null,
        region: getRegionForCountry(country.value),
        event_date: dates.start,
        end_date: dates.end,
        visibility: "shareable",
        allow_downloads: true,
        sort_order: usage.topLevelChapterCount,
      })
      .select("id")
      .single();
    if (error) return apiErrorResponse("api/plans", error, "Request failed. Please try again.", 500);
    chapterId = chapter.id;
    createdChapterId = chapter.id;
  }

  const { data: plan, error } = await supabase
    .from("trip_plans")
    .insert({
      owner_id: user.id,
      chapter_id: chapterId,
      title: title.value,
      country: country.value ?? null,
      start_date: dates.start,
      end_date: dates.end,
      share_token: createShareToken(),
      show_on_chapter:
        typeof (input.showOnChapter ?? input.show_on_chapter) === "boolean"
          ? Boolean(input.showOnChapter ?? input.show_on_chapter) && !!chapterId
          : false,
      companion_enabled:
        typeof (input.companionEnabled ?? input.companion_enabled) === "boolean"
          ? Boolean(input.companionEnabled ?? input.companion_enabled)
          : false,
    })
    .select(PLAN_SELECT)
    .single();
  if (error) {
    if (createdChapterId) {
      await supabase
        .from("chapters")
        .delete()
        .eq("id", createdChapterId)
        .eq("owner_id", user.id);
    }
    const status = error.code === "23505" ? 409 : 500;
    return apiErrorResponse("api/plans", error, "Request failed. Please try again.", status);
  }

  const dayRows = buildPlanDays(plan.id, dates.start, dates.end);
  if ("error" in dayRows) {
    await supabase.from("trip_plans").delete().eq("id", plan.id);
    if (createdChapterId) {
      await supabase
        .from("chapters")
        .delete()
        .eq("id", createdChapterId)
        .eq("owner_id", user.id);
    }
    return Response.json({ error: dayRows.error }, { status: 400 });
  }
  const { data: days, error: dayError } = await supabase
    .from("trip_plan_days")
    .insert(dayRows.value)
    .select(DAY_SELECT)
    .order("sort_order", { ascending: true });
  if (dayError) {
    await supabase.from("trip_plans").delete().eq("id", plan.id);
    if (createdChapterId) {
      await supabase
        .from("chapters")
        .delete()
        .eq("id", createdChapterId)
        .eq("owner_id", user.id);
    }
    return apiErrorResponse("api/plans", dayError, "Request failed. Please try again.", 500);
  }
  if (createdChapterId) {
    try {
      await syncPlanToLinkedChapter(supabase, user.id, plan.id);
    } catch (syncError) {
      await supabase.from("trip_plans").delete().eq("id", plan.id).eq("owner_id", user.id);
      await supabase
        .from("chapters")
        .delete()
        .eq("id", createdChapterId)
        .eq("owner_id", user.id);
      return apiErrorResponse("api/plans", syncError, "Unable to create linked day subchapters.", 500);
    }
  }
  const { data: linkedChapter, error: linkedChapterError } = chapterId
    ? await supabase
        .from("chapters")
        .select("id, title, share_token, country, category")
        .eq("id", chapterId)
        .eq("owner_id", user.id)
        .maybeSingle()
    : { data: null, error: null };
  if (linkedChapterError) {
    return apiErrorResponse("api/plans", linkedChapterError, "Request failed. Please try again.", 500);
  }

  return Response.json(
    {
      plan: {
        ...plan,
        linked_chapter: linkedChapter,
      },
      days: (days ?? []).map((day) => ({ ...day, stops: [] })),
      linkedChapter,
    },
    { status: 201 },
  );
}
