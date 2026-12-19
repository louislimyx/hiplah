import { cookies } from "next/headers";
import { readJson } from "@/lib/plans";
import {
  clearCompanionFailures,
  COMPANION_COOKIE_OPTIONS,
  delayFailedPinCheck,
  financeCompanionCookieName,
  financeThrottleKey,
  isCompanionThrottled,
  isValidCompanionPin,
  loadFinanceCompanionAuth,
  loadFinanceCompanionDetail,
  recordCompanionFailure,
  signFinanceCompanionSession,
  verifyCompanionPin,
} from "@/lib/financeCompanionAuth";

type Context = { params: Promise<{ financeToken: string }> };

export async function POST(request: Request, context: Context) {
  const { financeToken } = await context.params;
  const bucket = financeThrottleKey(request, financeToken);

  if (await isCompanionThrottled(bucket)) {
    return Response.json(
      { error: "Too many PIN attempts. Try again in 15 minutes." },
      { status: 429 },
    );
  }

  const input = await readJson(request);
  const pin = typeof input?.pin === "string" ? input.pin.trim() : "";
  if (!isValidCompanionPin(pin)) {
    await recordCompanionFailure(bucket);
    await delayFailedPinCheck();
    return Response.json(
      { error: "PIN must contain 4 to 8 digits." },
      { status: 400 },
    );
  }

  const auth = await loadFinanceCompanionAuth(financeToken);
  if (!auth || !auth.companion_enabled || !auth.pin_hash || !auth.pin_salt) {
    await recordCompanionFailure(bucket);
    await delayFailedPinCheck();
    return Response.json(
      { error: "This expense tracker link is not active." },
      { status: 404 },
    );
  }

  const valid = verifyCompanionPin(pin, auth.pin_hash, auth.pin_salt);
  if (!valid) {
    await recordCompanionFailure(bucket);
    await delayFailedPinCheck();
    return Response.json({ error: "Incorrect PIN." }, { status: 401 });
  }

  await clearCompanionFailures(bucket);

  const sessionValue = signFinanceCompanionSession(
    {
      trackerId: auth.tracker_id,
      pinVersion: auth.pin_version,
      exp: Date.now() + COMPANION_COOKIE_OPTIONS.maxAge * 1000,
    },
    auth,
  );

  const cookieStore = await cookies();
  cookieStore.set(
    financeCompanionCookieName(auth.tracker_id),
    sessionValue,
    COMPANION_COOKIE_OPTIONS,
  );

  const detail = await loadFinanceCompanionDetail(auth.tracker_id);
  if (!detail) {
    return Response.json(
      { error: "Unable to load expense tracker." },
      { status: 500 },
    );
  }

  return Response.json({ unlocked: true, detail });
}
