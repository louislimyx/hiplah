import { NextResponse } from "next/server";
import {
  clearCompanionFailures,
  COMPANION_COOKIE_OPTIONS,
  delayFailedPinCheck,
  isCompanionThrottled,
  isValidCompanionPin,
  loadUnifiedCompanionAuth,
  loadUnifiedCompanionTrip,
  recordCompanionFailure,
  signUnifiedCompanionSession,
  unifiedCompanionCookieName,
  unifiedThrottleKey,
  verifyCompanionPin,
} from "@/lib/unifiedCompanionAuth";

type Context = { params: Promise<{ token: string }> };

export async function POST(request: Request, context: Context) {
  const { token } = await context.params;
  const key = unifiedThrottleKey(request, token);

  if (await isCompanionThrottled(key)) {
    return NextResponse.json(
      { error: "Too many PIN attempts. Please wait 15 minutes and try again." },
      { status: 429 },
    );
  }

  let body: { pin?: unknown };
  try {
    body = (await request.json()) as { pin?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const pin = typeof body.pin === "string" ? body.pin.trim() : "";
  if (!isValidCompanionPin(pin)) {
    return NextResponse.json(
      { error: "Enter a 4 to 8 digit PIN." },
      { status: 400 },
    );
  }

  const auth = await loadUnifiedCompanionAuth(token);
  if (!auth || !auth.is_enabled || !auth.pin_hash || !auth.pin_salt) {
    return NextResponse.json(
      { error: "This companion trip link is not active." },
      { status: 404 },
    );
  }

  const valid = verifyCompanionPin(pin, auth.pin_hash, auth.pin_salt);
  if (!valid) {
    await recordCompanionFailure(key);
    await delayFailedPinCheck();
    return NextResponse.json({ error: "Incorrect PIN." }, { status: 401 });
  }

  await clearCompanionFailures(key);
  const trip = await loadUnifiedCompanionTrip(token);
  if (!trip) {
    return NextResponse.json(
      { error: "This companion trip link is not active." },
      { status: 404 },
    );
  }

  const signed = signUnifiedCompanionSession(
    {
      linkId: auth.link_id,
      pinVersion: auth.pin_version,
      exp: Date.now() + COMPANION_COOKIE_OPTIONS.maxAge * 1000,
    },
    auth,
  );

  const response = NextResponse.json({ trip });
  response.cookies.set(
    unifiedCompanionCookieName(auth.link_id),
    signed,
    COMPANION_COOKIE_OPTIONS,
  );
  return response;
}
