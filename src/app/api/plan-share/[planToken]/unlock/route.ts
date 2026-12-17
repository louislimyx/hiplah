import { cookies } from "next/headers";
import {
  clearCompanionFailures,
  companionCookieName,
  COMPANION_COOKIE_OPTIONS,
  delayFailedPinCheck,
  isCompanionThrottled,
  isValidCompanionPin,
  recordCompanionFailure,
  signCompanionSession,
  throttleKey,
  verifyCompanionPin,
} from "@/lib/planCompanionAuth";
import {
  getCompanionAuth,
  readCompanionDetail,
} from "@/lib/planCompanionServer";
import { readJson } from "@/lib/plans";

type Context = { params: Promise<{ planToken: string }> };

export async function POST(request: Request, context: Context) {
  const { planToken } = await context.params;
  const loaded = await getCompanionAuth(planToken);
  if (!loaded.plan || !loaded.plan.companion_enabled) {
    return Response.json(
      { error: "This plan link is not active." },
      { status: 410 },
    );
  }
  const input = await readJson(request);
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const pin = input?.pin;
  if (name.length < 1 || name.length > 40) {
    return Response.json(
      { error: "Enter a name between 1 and 40 characters." },
      { status: 400 },
    );
  }
  if (!isValidCompanionPin(pin)) {
    return Response.json(
      { error: "Enter a PIN with 4 to 8 digits." },
      { status: 400 },
    );
  }
  const key = throttleKey(request, planToken);
  if (await isCompanionThrottled(key)) {
    return Response.json(
      { error: "Too many attempts. Try again in a few minutes." },
      { status: 429 },
    );
  }
  if (
    !verifyCompanionPin(pin, loaded.plan.pin_hash, loaded.plan.pin_salt)
  ) {
    await recordCompanionFailure(key);
    await delayFailedPinCheck();
    return Response.json(
      { error: "Incorrect PIN. Please try again." },
      { status: 401 },
    );
  }
  await clearCompanionFailures(key);
  const session = {
    planId: loaded.plan.id,
    pinVersion: loaded.plan.pin_version,
    name,
    exp: Date.now() + COMPANION_COOKIE_OPTIONS.maxAge * 1000,
  };
  (await cookies()).set(
    companionCookieName(loaded.plan.id),
    signCompanionSession(session, loaded.plan),
    COMPANION_COOKIE_OPTIONS,
  );
  const detail = await readCompanionDetail(
    loaded.serviceSupabase,
    loaded.plan.id,
    false,
  );
  if (!detail) {
    return Response.json(
      { error: "This plan link is not active." },
      { status: 410 },
    );
  }
  return Response.json({ ...detail, companionName: name, isOwner: false });
}
