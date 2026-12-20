import { NextResponse } from "next/server";
import {
  COMPANION_COOKIE_OPTIONS,
  loadVaultCompanionAuth,
  vaultCompanionCookieName,
} from "@/lib/vaultCompanionAuth";

type Context = { params: Promise<{ vaultToken: string }> };

export async function POST(_request: Request, context: Context) {
  const { vaultToken } = await context.params;
  const auth = await loadVaultCompanionAuth(vaultToken);
  const response = NextResponse.json({ ok: true });

  if (auth) {
    response.cookies.set(vaultCompanionCookieName(auth.vault_id), "", {
      ...COMPANION_COOKIE_OPTIONS,
      maxAge: 0,
    });
  }
  return response;
}
