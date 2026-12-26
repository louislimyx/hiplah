import { apiErrorResponse } from "@/lib/apiError";
import { companionUnauthorized, resolveCompanionAccess } from "@/lib/planCompanionServer";
import { isUuid, readJson } from "@/lib/plans";

type Context = { params: Promise<{ planToken: string; dayId: string }> };

export async function PATCH(request: Request, context: Context) {
  const { planToken, dayId } = await context.params;
  const access = await resolveCompanionAccess(planToken);
  if (!access.plan) {
    return Response.json({ error: "This plan link is not active." }, { status: 404 });
  }
  if (!access.isOwner && !access.session) return companionUnauthorized(access.plan);
  if (!isUuid(dayId)) return Response.json({ error: "Invalid day ID." }, { status: 400 });
  const input = await readJson(request);
  if (
    !Array.isArray(input?.orderedStopIds) ||
    !input.orderedStopIds.every((id) => typeof id === "string" && isUuid(id))
  ) {
    return Response.json({ error: "Invalid stop order." }, { status: 400 });
  }
  const { error } = await access.serviceSupabase.rpc(
    "companion_reorder_trip_plan_stops",
    {
      p_plan_id: access.plan.id,
      p_day_id: dayId,
      p_ordered_stop_ids: input.orderedStopIds,
      p_allow_owner: access.isOwner,
    },
  );
  if (error) return apiErrorResponse("api/plan-share/[planToken]/days/[dayId]/stops/reorder", error, "Request failed. Please try again.", 400);
  return Response.json({ orderedStopIds: input.orderedStopIds });
}
