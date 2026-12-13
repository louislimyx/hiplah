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
        { active: false, error: "This trip plan link is not active." },
        { status: 404 },
      );
    }
    if (!access.isOwner && !access.session) {
      return companionUnauthorized(access.plan);
    }
    const detail = await readCompanionDetail(access.supabase, access.plan.id);
    if (!detail) {
      return Response.json(
        { active: false, error: "This trip plan link is not active." },
        { status: 410 },
      );
    }
    return Response.json({
      ...detail,
      companionName: access.session?.name ?? "Owner",
      isOwner: access.isOwner,
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof Error ? error.message : "Unable to load this plan." },
      { status: 500 },
    );
  }
}
