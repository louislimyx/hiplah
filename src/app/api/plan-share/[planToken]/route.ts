import { apiErrorResponse } from "@/lib/apiError";
import {
  companionUnauthorized,
  readCompanionDetail,
  resolveCompanionAccess,
} from "@/lib/planCompanionServer";

type Context = { params: Promise<{ planToken: string }> };

export async function GET(_request: Request, context: Context) {
  const { planToken } = await context.params;
  try {
    const access = await resolveCompanionAccess(planToken);
    if (!access.plan) {
      return Response.json(
        { active: false, error: "This plan link is not active." },
        { status: 404 },
      );
    }
    if (!access.isOwner && !access.session) {
      return companionUnauthorized(access.plan);
    }
    const detail = await readCompanionDetail(
      access.serviceSupabase,
      access.plan.id,
      access.isOwner,
    );
    if (!detail) {
      return Response.json(
        { active: false, error: "This plan link is not active." },
        { status: 410 },
      );
    }
    return Response.json({
      ...detail,
      companionName: access.session?.name ?? "Owner",
      isOwner: access.isOwner,
    });
  } catch (error) {
    return apiErrorResponse("api/plan-share/[planToken]", error, "Unable to load this plan.", 500);
  }
}
