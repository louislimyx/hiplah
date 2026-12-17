import { cookies } from "next/headers";
import {
  COMPANION_COOKIE_OPTIONS,
  financeCompanionCookieName,
  loadFinanceCompanionAuth,
} from "@/lib/financeCompanionAuth";

type Context = { params: Promise<{ financeToken: string }> };

export async function POST(_request: Request, context: Context) {
  const { financeToken } = await context.params;
  const auth = await loadFinanceCompanionAuth(financeToken);
  if (auth) {
    const cookieStore = await cookies();
    cookieStore.set(financeCompanionCookieName(auth.tracker_id), "", {
      ...COMPANION_COOKIE_OPTIONS,
      maxAge: 0,
    });
  }
  return Response.json({ locked: true });
}
