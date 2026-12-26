import { NextResponse } from "next/server";
import {
  COMPANION_COOKIE_OPTIONS,
  loadUnifiedCompanionAuth,
  unifiedCompanionCookieName,
} from "@/lib/unifiedCompanionAuth";

type Context = { params: Promise<{ token: string }> };

export async function POST(_request: Request, context: Context) {
  const { token } = await context.params;
  const auth = await loadUnifiedCompanionAuth(token);
  const response = NextResponse.json({ ok: true });
  if (auth) {
    response.cookies.set(unifiedCompanionCookieName(auth.link_id), "", {
      ...COMPANION_COOKIE_OPTIONS,
      maxAge: 0,
    });
  }
  return response;
}
