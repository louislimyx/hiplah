import { apiErrorResponse } from "@/lib/apiError";
import { isValidDateString } from "@/lib/dates";
import {
  DAY_SELECT,
  getOwnedDay,
  getOwnedPlan,
  isUuid,
  parseLatitude,
  parseLongitude,
  parseOptionalText,
  parseRequiredText,
  parseStayMapUrl,
  parseTransports,
  readJson,
} from "@/lib/plans";
import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";

type Context = { params: Promise<{ id: string; dayId: string }> };

export async function PATCH(request: Request, context: Context) {
  const { id, dayId } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  const found = await getOwnedDay(owned.supabase, owned.plan.id, dayId);
  if (found.response) return found.response;
  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const update: {
    title?: string;
    summary?: string | null;
    plan_date?: string | null;
    linked_subchapter_id?: string | null;
    night_area?: string | null;
    stay_name?: string | null;
    stay_map_url?: string | null;
    stay_latitude?: number | null;
    stay_longitude?: number | null;
    transports?: string[];
    updated_at: string;
  } = { updated_at: new Date().toISOString() };
  if (input.title !== undefined) {
    const title = parseRequiredText(input.title, "Day title");
    if ("error" in title) {
      return Response.json({ error: title.error }, { status: 400 });
    }
    if (title.value.length > MAX_CHAPTER_TITLE_LENGTH) {
      return Response.json(
        { error: `Day title must be ${MAX_CHAPTER_TITLE_LENGTH} characters or fewer.` },
        { status: 400 },
      );
    }
    update.title = title.value;
  }
  if (input.summary !== undefined) {
    const summary = parseOptionalText(input.summary, "Summary");
    if ("error" in summary) {
      return Response.json({ error: summary.error }, { status: 400 });
    }
    update.summary = summary.value;
  }
  if (input.night_area !== undefined) {
    const nightArea = parseOptionalText(input.night_area, "Night area");
    if ("error" in nightArea) return Response.json({ error: nightArea.error }, { status: 400 });
    update.night_area = nightArea.value;
  }
  if (input.stay_name !== undefined) {
    const stayName = parseOptionalText(input.stay_name, "Stay name");
    if ("error" in stayName) return Response.json({ error: stayName.error }, { status: 400 });
    update.stay_name = stayName.value;
  }
  if (input.stay_map_url !== undefined) {
    const stayMapUrl = parseStayMapUrl(input.stay_map_url);
    if ("error" in stayMapUrl) return Response.json({ error: stayMapUrl.error }, { status: 400 });
    update.stay_map_url = stayMapUrl.value;
  }
  if (input.stay_latitude !== undefined || input.stayLatitude !== undefined) {
    const stayLatitude = parseLatitude(
      input.stay_latitude !== undefined ? input.stay_latitude : input.stayLatitude,
      "Stay latitude",
    );
    if ("error" in stayLatitude) return Response.json({ error: stayLatitude.error }, { status: 400 });
    update.stay_latitude = stayLatitude.value;
  }
  if (input.stay_longitude !== undefined || input.stayLongitude !== undefined) {
    const stayLongitude = parseLongitude(
      input.stay_longitude !== undefined ? input.stay_longitude : input.stayLongitude,
      "Stay longitude",
    );
    if ("error" in stayLongitude) return Response.json({ error: stayLongitude.error }, { status: 400 });
    update.stay_longitude = stayLongitude.value;
  }
  if (input.transports !== undefined) {
    const transports = parseTransports(input.transports);
    if ("error" in transports) return Response.json({ error: transports.error }, { status: 400 });
    update.transports = transports.value;
  }
  if (input.planDate !== undefined || input.plan_date !== undefined) {
    const date = parseOptionalText(
      input.planDate !== undefined ? input.planDate : input.plan_date,
      "Plan date",
    );
    if ("error" in date) {
      return Response.json({ error: date.error }, { status: 400 });
    }
    if (date.value && !isValidDateString(date.value)) {
      return Response.json({ error: "Enter a valid plan date." }, { status: 400 });
    }
    update.plan_date = date.value;
  }
  if (input.linkedSubchapterId !== undefined) {
    if (input.linkedSubchapterId === null) {
      update.linked_subchapter_id = null;
    } else {
      if (
        typeof input.linkedSubchapterId !== "string" ||
        !isUuid(input.linkedSubchapterId) ||
        !owned.plan.chapter_id
      ) {
        return Response.json(
          { error: "Invalid linked subchapter ID." },
          { status: 400 },
        );
      }
      const { data: subchapter, error } = await owned.supabase
        .from("chapters")
        .select("id")
        .eq("id", input.linkedSubchapterId)
        .eq("parent_chapter_id", owned.plan.chapter_id)
        .eq("owner_id", owned.user.id)
        .maybeSingle();
      if (error) return apiErrorResponse("api/plans/[id]/days/[dayId]", error, "Request failed. Please try again.", 500);
      if (!subchapter) {
        return Response.json(
          { error: "You cannot link that subchapter." },
          { status: 403 },
        );
      }
      update.linked_subchapter_id = subchapter.id;
    }
  }

  const { data: day, error } = await owned.supabase
    .from("trip_plan_days")
    .update(update)
    .eq("id", found.day.id)
    .eq("plan_id", owned.plan.id)
    .select(DAY_SELECT)
    .single();
  if (error) return apiErrorResponse("api/plans/[id]/days/[dayId]", error, "Request failed. Please try again.", 500);
  return Response.json({ day });
}

export async function DELETE(_request: Request, context: Context) {
  const { id, dayId } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  const found = await getOwnedDay(owned.supabase, owned.plan.id, dayId);
  if (found.response) return found.response;

  const { error } = await owned.supabase
    .from("trip_plan_days")
    .delete()
    .eq("id", found.day.id)
    .eq("plan_id", owned.plan.id);
  if (error) return apiErrorResponse("api/plans/[id]/days/[dayId]", error, "Request failed. Please try again.", 500);

  const { data: days, error: dayError } = await owned.supabase
    .from("trip_plan_days")
    .select("id")
    .eq("plan_id", owned.plan.id)
    .order("sort_order", { ascending: true });
  if (dayError) return apiErrorResponse("api/plans/[id]/days/[dayId]", dayError, "Request failed. Please try again.", 500);
  for (const [index, day] of (days ?? []).entries()) {
    const { error: updateError } = await owned.supabase
      .from("trip_plan_days")
      .update({
        day_number: index + 1,
        sort_order: index,
        updated_at: new Date().toISOString(),
      })
      .eq("id", day.id)
      .eq("plan_id", owned.plan.id);
    if (updateError) {
      return apiErrorResponse("api/plans/[id]/days/[dayId]", updateError, "Request failed. Please try again.", 500);
    }
  }
  return Response.json({ deleted: true });
}
