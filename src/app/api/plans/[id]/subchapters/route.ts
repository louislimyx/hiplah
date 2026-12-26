import { apiErrorResponse } from "@/lib/apiError";
import { getOwnedPlan, isUuid, readJson } from "@/lib/plans";
import { getRegionForCountry } from "@/lib/taxonomy";
import { MAX_SUBCHAPTERS_PER_CHAPTER } from "@/lib/quotas";

type Context = { params: Promise<{ id: string }> };

const CHAPTER_SELECT =
  "id, owner_id, parent_chapter_id, sort_order, country, region, city, category, title, subtitle, event_date, end_date, visibility, allow_downloads, view_count, share_token, created_at";

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (!owned.plan.chapter_id) {
    return Response.json(
      { error: "Link or create a photo chapter first." },
      { status: 400 },
    );
  }

  const [
    { data: parent, error: parentError },
    { data: days, error: daysError },
    { count: subchapterCount, error: countError },
  ] = await Promise.all([
    owned.supabase
      .from("chapters")
      .select(
        "id, owner_id, parent_chapter_id, visibility, allow_downloads, country, category",
      )
      .eq("id", owned.plan.chapter_id)
      .eq("owner_id", owned.user.id)
      .maybeSingle(),
    owned.supabase
      .from("trip_plan_days")
      .select("id, title, plan_date, linked_subchapter_id, sort_order")
      .eq("plan_id", owned.plan.id)
      .order("sort_order", { ascending: true }),
    owned.supabase
      .from("chapters")
      .select("id", { count: "exact", head: true })
      .eq("parent_chapter_id", owned.plan.chapter_id)
      .eq("owner_id", owned.user.id),
  ]);
  if (parentError) {
    return apiErrorResponse("api/plans/[id]/subchapters", parentError, "Request failed. Please try again.", 500);
  }
  if (daysError) {
    return apiErrorResponse("api/plans/[id]/subchapters", daysError, "Request failed. Please try again.", 500);
  }
  if (countError) {
    return apiErrorResponse("api/plans/[id]/subchapters", countError, "Request failed. Please try again.", 500);
  }
  if (!parent || parent.parent_chapter_id) {
    return Response.json(
      { error: "The linked chapter is not available." },
      { status: 404 },
    );
  }
  if (!days?.length) {
    return Response.json(
      { error: "Add at least one plan day first." },
      { status: 400 },
    );
  }
  if (input.dayId !== undefined && (typeof input.dayId !== "string" || !isUuid(input.dayId))) {
    return Response.json({ error: "Invalid day ID." }, { status: 400 });
  }
  if (
    input.generateAll !== undefined &&
    typeof input.generateAll !== "boolean"
  ) {
    return Response.json(
      { error: "Generate all must be true or false." },
      { status: 400 },
    );
  }
  if (!input.dayId && input.generateAll !== true) {
    return Response.json(
      { error: "Choose one day or set generateAll to true." },
      { status: 400 },
    );
  }
  if (input.dayId && input.generateAll === true) {
    return Response.json(
      { error: "Generate one day or all days, not both." },
      { status: 400 },
    );
  }
  if (input.dayId) {
    const day = days.find((item) => item.id === input.dayId);
    if (!day) {
      return Response.json({ error: "Plan day not found." }, { status: 404 });
    }
  }
  const candidateDays = input.dayId
    ? days.filter((day) => day.id === input.dayId)
    : input.generateAll === false
      ? []
      : days;
  const unlinkedDays = candidateDays.filter(
    (day) => !day.linked_subchapter_id,
  );
  if (!unlinkedDays.length) {
    return Response.json({
      subchapters: [],
      skipped: candidateDays.length,
      created: 0,
    });
  }
  if ((subchapterCount ?? 0) + unlinkedDays.length > MAX_SUBCHAPTERS_PER_CHAPTER) {
    return Response.json(
      {
        error: `A chapter can have up to ${MAX_SUBCHAPTERS_PER_CHAPTER} subchapters.`,
      },
      { status: 403 },
    );
  }

  const insertedRows = unlinkedDays.map((day, index) => ({
    owner_id: owned.user.id,
    parent_chapter_id: parent.id,
    sort_order: (subchapterCount ?? 0) + index,
    title: day.title.trim() || `Day ${day.sort_order + 1}`,
    subtitle: null,
    event_date: day.plan_date,
    end_date: day.plan_date,
    visibility: parent.visibility === "profile" ? "shareable" : parent.visibility,
    allow_downloads: parent.allow_downloads,
    country: parent.country,
    region: getRegionForCountry(parent.country),
    city: null,
    category: parent.category,
  }));
  const { data: subchapters, error } = await owned.supabase
    .from("chapters")
    .insert(insertedRows)
    .select(CHAPTER_SELECT);
  if (error) return apiErrorResponse("api/plans/[id]/subchapters", error, "Request failed. Please try again.", 500);

  for (const [index, day] of unlinkedDays.entries()) {
    const subchapter = subchapters?.[index];
    if (!subchapter) {
      return Response.json(
        { error: "Subchapters were created but could not be linked to days." },
        { status: 500 },
      );
    }
    const { error: linkError } = await owned.supabase
      .from("trip_plan_days")
      .update({
        linked_subchapter_id: subchapter.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", day.id)
      .eq("plan_id", owned.plan.id);
    if (linkError) {
      await owned.supabase
        .from("trip_plan_days")
        .update({ linked_subchapter_id: null })
        .eq("plan_id", owned.plan.id)
        .in(
          "id",
          unlinkedDays.map((day) => day.id),
        );
      await owned.supabase
        .from("chapters")
        .delete()
        .in(
          "id",
          (subchapters ?? []).map((chapter) => chapter.id),
        )
        .eq("owner_id", owned.user.id);
      return apiErrorResponse("api/plans/[id]/subchapters", linkError, "Request failed. Please try again.", 500);
    }
  }

  return Response.json({
    subchapters: subchapters ?? [],
    skipped: candidateDays.length - unlinkedDays.length,
    created: subchapters?.length ?? 0,
  }, { status: 201 });
}
