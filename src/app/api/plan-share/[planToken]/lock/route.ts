import { cookies } from "next/headers";
import { companionCookieName, COMPANION_COOKIE_OPTIONS } from "@/lib/planCompanionAuth";
import { getCompanionAuth } from "@/lib/planCompanionServer";

type Context = { params: Promise<{ planToken: string }> };

export async function POST(_request: Request, context: Context) {
  const { planToken } = await context.params;
  const { plan } = await getCompanionAuth(planToken);
  if (plan) {
    (await cookies()).set(companionCookieName(plan.id), "", {
      ...COMPANION_COOKIE_OPTIONS,
      maxAge: 0,
    });
  }
  return Response.json({ locked: true });
}
