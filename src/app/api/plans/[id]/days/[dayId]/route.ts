import { isValidDateString } from "@/lib/dates";
import {
  DAY_SELECT,
  getOwnedDay,
  getOwnedPlan,
  isUuid,
  parseOptionalText,
  parseRequiredText,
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
      if (error) return Response.json({ error: error.message }, { status: 500 });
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
  if (error) return Response.json({ error: error.message }, { status: 500 });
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
  if (error) return Response.json({ error: error.message }, { status: 500 });

  const { data: days, error: dayError } = await owned.supabase
    .from("trip_plan_days")
    .select("id")
    .eq("plan_id", owned.plan.id)
    .order("sort_order", { ascending: true });
  if (dayError) return Response.json({ error: dayError.message }, { status: 500 });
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
      return Response.json({ error: updateError.message }, { status: 500 });
    }
  }
  return Response.json({ deleted: true });
}
