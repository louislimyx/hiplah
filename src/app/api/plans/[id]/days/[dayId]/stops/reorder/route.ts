import { apiErrorResponse } from "@/lib/apiError";
import { getOwnedDay, getOwnedPlan, readJson } from "@/lib/plans";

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
  if (
    !Array.isArray(input.orderedStopIds) ||
    !input.orderedStopIds.every((item) => typeof item === "string")
  ) {
    return Response.json({ error: "Invalid stop order." }, { status: 400 });
  }
  const orderedIds = input.orderedStopIds as string[];
  const { data: stops, error } = await owned.supabase
    .from("trip_plan_stops")
    .select("id")
    .eq("day_id", found.day.id)
    .eq("plan_id", owned.plan.id);
  if (error) return apiErrorResponse("api/plans/[id]/days/[dayId]/stops/reorder", error, "Request failed. Please try again.", 500);
  const validIds = new Set((stops ?? []).map((stop) => stop.id));
  if (
    orderedIds.length !== validIds.size ||
    new Set(orderedIds).size !== orderedIds.length ||
    orderedIds.some((stopId) => !validIds.has(stopId))
  ) {
    return Response.json(
      { error: "Order must include every stop once." },
      { status: 400 },
    );
  }
  for (const [sortOrder, stopId] of orderedIds.entries()) {
    const { error: updateError } = await owned.supabase
      .from("trip_plan_stops")
      .update({
        sort_order: sortOrder,
        updated_at: new Date().toISOString(),
      })
      .eq("id", stopId)
      .eq("day_id", found.day.id)
      .eq("plan_id", owned.plan.id);
    if (updateError) {
      return apiErrorResponse("api/plans/[id]/days/[dayId]/stops/reorder", updateError, "Request failed. Please try again.", 500);
    }
  }
  return Response.json({ orderedStopIds: orderedIds });
}
