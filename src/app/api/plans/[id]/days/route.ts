import { apiErrorResponse } from "@/lib/apiError";
import {
  DAY_SELECT,
  getOwnedPlan,
  isUuid,
  MAX_PLAN_DAYS,
  parseLatitude,
  parseLongitude,
  parseOptionalText,
  parseRequiredText,
  parseStayMapUrl,
  parseTransports,
  readJson,
  syncPlanToLinkedChapter,
} from "@/lib/plans";
import { isValidDateString } from "@/lib/dates";
import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  const requestedTitle = input.title;
  if (requestedTitle !== undefined) {
    const title = parseRequiredText(requestedTitle, "Day title");
    if ("error" in title) {
      return Response.json({ error: title.error }, { status: 400 });
    }
    if (title.value.length > MAX_CHAPTER_TITLE_LENGTH) {
      return Response.json(
        {
          error: `Day title must be ${MAX_CHAPTER_TITLE_LENGTH} characters or fewer.`,
        },
        { status: 400 },
      );
    }
  }
  if (
    typeof requestedTitle === "string" &&
    requestedTitle.trim().length > MAX_CHAPTER_TITLE_LENGTH
  ) {
    return Response.json(
      {
        error: `Day title must be ${MAX_CHAPTER_TITLE_LENGTH} characters or fewer.`,
      },
      { status: 400 },
    );
  }
  const summary = parseOptionalText(input.summary, "Summary");
  const nightArea = parseOptionalText(input.night_area, "Night area");
  const stayName = parseOptionalText(input.stay_name, "Stay name");
  const stayMapUrl = parseStayMapUrl(input.stay_map_url);
  const stayLatitude = parseLatitude(
    input.stay_latitude !== undefined ? input.stay_latitude : input.stayLatitude,
    "Stay latitude",
  );
  const stayLongitude = parseLongitude(
    input.stay_longitude !== undefined ? input.stay_longitude : input.stayLongitude,
    "Stay longitude",
  );
  const transports = parseTransports(input.transports);
  if ("error" in nightArea) return Response.json({ error: nightArea.error }, { status: 400 });
  if ("error" in stayName) return Response.json({ error: stayName.error }, { status: 400 });
  if ("error" in stayMapUrl) return Response.json({ error: stayMapUrl.error }, { status: 400 });
  if ("error" in stayLatitude) return Response.json({ error: stayLatitude.error }, { status: 400 });
  if ("error" in stayLongitude) return Response.json({ error: stayLongitude.error }, { status: 400 });
  if ("error" in transports) return Response.json({ error: transports.error }, { status: 400 });
  if ("error" in summary) {
    return Response.json({ error: summary.error }, { status: 400 });
  }
  const planDate = parseOptionalText(
    input.planDate !== undefined ? input.planDate : input.plan_date,
    "Plan date",
  );
  if ("error" in planDate) {
    return Response.json({ error: planDate.error }, { status: 400 });
  }
  if (planDate.value && !isValidDateString(planDate.value)) {
    return Response.json({ error: "Enter a valid plan date." }, { status: 400 });
  }

  let linkedSubchapterId: string | null = null;
  if (input.linkedSubchapterId !== undefined && input.linkedSubchapterId !== null) {
    if (
      typeof input.linkedSubchapterId !== "string" ||
      !isUuid(input.linkedSubchapterId)
    ) {
      return Response.json(
        { error: "Invalid linked subchapter ID." },
        { status: 400 },
      );
    }
    if (!owned.plan.chapter_id) {
      return Response.json(
        { error: "Link a chapter before linking a subchapter." },
        { status: 409 },
      );
    }
    const { data: chapter, error } = await owned.supabase
      .from("chapters")
      .select("id")
      .eq("id", input.linkedSubchapterId)
      .eq("parent_chapter_id", owned.plan.chapter_id)
      .eq("owner_id", owned.user.id)
      .maybeSingle();
    if (error) return apiErrorResponse("api/plans/[id]/days", error, "Request failed. Please try again.", 500);
    if (!chapter) {
      return Response.json(
        { error: "You cannot link that subchapter." },
        { status: 403 },
      );
    }
    linkedSubchapterId = chapter.id;
  }

  const { data: lastDays, error: orderError, count } = await owned.supabase
    .from("trip_plan_days")
    .select("day_number, sort_order, plan_date", { count: "exact" })
    .eq("plan_id", owned.plan.id)
    .order("sort_order", { ascending: false })
    .limit(1);
  if (orderError) {
    return apiErrorResponse("api/plans/[id]/days", orderError, "Request failed. Please try again.", 500);
  }
  if ((count ?? 0) >= MAX_PLAN_DAYS) {
    return Response.json(
      { error: `Plans are limited to ${MAX_PLAN_DAYS} days.` },
      { status: 400 },
    );
  }
  const lastDay = lastDays?.[0];
  const title =
    typeof requestedTitle === "string" && requestedTitle.trim()
      ? requestedTitle.trim()
      : `Day ${(lastDay?.day_number ?? 0) + 1}`;
  const fallbackDate = lastDay?.plan_date
    ? new Date(
        new Date(`${lastDay.plan_date}T00:00:00.000Z`).valueOf() + 86_400_000,
      )
        .toISOString()
        .slice(0, 10)
    : owned.plan.start_date;
  const { data: day, error } = await owned.supabase
    .from("trip_plan_days")
    .insert({
      plan_id: owned.plan.id,
      title,
      summary: summary.value ?? null,
      night_area: nightArea.value ?? null,
      stay_name: stayName.value ?? null,
      stay_map_url: stayMapUrl.value ?? null,
      stay_latitude: stayLatitude.value ?? null,
      stay_longitude: stayLongitude.value ?? null,
      transports: transports.value ?? [],
      plan_date: planDate.value ?? fallbackDate,
      linked_subchapter_id: linkedSubchapterId,
      day_number: (lastDay?.day_number ?? 0) + 1,
      sort_order: (lastDay?.sort_order ?? -1) + 1,
    })
    .select(DAY_SELECT)
    .single();
  if (error) return apiErrorResponse("api/plans/[id]/days", error, "Request failed. Please try again.", 500);
  if (owned.plan.chapter_id) {
    try {
      await syncPlanToLinkedChapter(
        owned.supabase,
        owned.user.id,
        owned.plan.id,
      );
    } catch (syncError) {
      console.error("[api/plans/[id]/days] Subchapter sync failed:", syncError);
      return Response.json(
        {
          error: "Day added but its subchapter could not be created.",
          day: { ...day, stops: [] },
        },
        { status: 500 },
      );
    }
  }
  return Response.json({ day: { ...day, stops: [] } }, { status: 201 });
}
