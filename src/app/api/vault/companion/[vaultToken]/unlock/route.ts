import { NextResponse } from "next/server";
import {
  clearCompanionFailures,
  COMPANION_COOKIE_OPTIONS,
  delayFailedPinCheck,
  isCompanionThrottled,
  isValidCompanionPin,
  loadVaultCompanionAuth,
  loadVaultCompanionDetail,
  recordCompanionFailure,
  signVaultCompanionSession,
  vaultCompanionCookieName,
  vaultThrottleKey,
  verifyCompanionPin,
} from "@/lib/vaultCompanionAuth";

type Context = { params: Promise<{ vaultToken: string }> };

export async function POST(request: Request, context: Context) {
  const { vaultToken } = await context.params;
  const throttle = vaultThrottleKey(request, vaultToken);

  if (await isCompanionThrottled(throttle)) {
    return NextResponse.json(
      { error: "Too many incorrect PIN attempts. Try again in 15 minutes." },
      { status: 429 },
    );
  }

  let body: { pin?: unknown; website?: unknown };
  try {
    body = (await request.json()) as { pin?: unknown; website?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  // Honeypot field
  if (typeof body.website === "string" && body.website.trim().length > 0) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const auth = await loadVaultCompanionAuth(vaultToken);
  if (!auth || !auth.companion_enabled || !auth.pin_hash || !auth.pin_salt) {
    return NextResponse.json(
      { error: "This vault link is not active." },
      { status: 404 },
    );
  }

  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  if (
    !isValidCompanionPin(pin) ||
    !verifyCompanionPin(pin, auth.pin_hash, auth.pin_salt)
  ) {
    await recordCompanionFailure(throttle);
    await delayFailedPinCheck();
    return NextResponse.json(
      { error: "Incorrect PIN. Please try again." },
      { status: 401 },
    );
  }

  await clearCompanionFailures(throttle);

  const detail = await loadVaultCompanionDetail(auth.vault_id);
  if (!detail) {
    return NextResponse.json(
      { error: "This vault link is not active." },
      { status: 404 },
    );
  }

  const sessionToken = signVaultCompanionSession(
    {
      vaultId: auth.vault_id,
      pinVersion: auth.pin_version,
      exp: Date.now() + COMPANION_COOKIE_OPTIONS.maxAge * 1000,
    },
    auth,
  );

  const response = NextResponse.json({ detail });
  response.cookies.set(
    vaultCompanionCookieName(auth.vault_id),
    sessionToken,
    COMPANION_COOKIE_OPTIONS,
  );
  return response;
}
