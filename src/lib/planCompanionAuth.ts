import "server-only";

import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";

export type PlanCompanionAuth = {
  id: string;
  title: string;
  companion_enabled: boolean;
  pin_hash: string | null;
  pin_salt: string | null;
  pin_version: number;
};

export type CompanionSession = {
  planId: string;
  pinVersion: number;
  name: string;
  exp: number;
};

export const COMPANION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 30,
};

const failureAttempts = new Map<string, number[]>();

export function isValidCompanionPin(pin: unknown): pin is string {
  return typeof pin === "string" && /^\d{4,8}$/.test(pin);
}

export function hashCompanionPin(pin: string) {
  if (!isValidCompanionPin(pin)) {
    throw new Error("PIN must contain 4 to 8 digits.");
  }
  const pinSalt = randomBytes(16).toString("hex");
  return {
    pinHash: scryptSync(pin, pinSalt, 64).toString("hex"),
    pinSalt,
  };
}

export function verifyCompanionPin(
  pin: string,
  pinHash: string | null,
  pinSalt: string | null,
) {
  if (
    !isValidCompanionPin(pin) ||
    !pinHash ||
    !pinSalt ||
    !/^[a-f0-9]{128}$/i.test(pinHash) ||
    !/^[a-f0-9]{32}$/i.test(pinSalt)
  ) {
    return false;
  }
  const actual = scryptSync(pin, pinSalt, 64);
  const expected = Buffer.from(pinHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function companionCookieName(planId: string) {
  return `hiplah_plan_companion_${planId.replaceAll("-", "").slice(0, 12)}`;
}

export function signCompanionSession(
  session: CompanionSession,
  plan: PlanCompanionAuth,
) {
  const payload = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  const signature = companionSignature(payload, plan);
  return `${payload}.${signature}`;
}

export function verifyCompanionSession(
  value: string | undefined,
  plan: PlanCompanionAuth,
): CompanionSession | null {
  if (!value) return null;
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) return null;
  const expected = companionSignature(payload, plan);
  const actualBuffer = Buffer.from(signature, "utf8");
  const expectedBuffer = Buffer.from(expected, "utf8");
  if (
    actualBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(actualBuffer, expectedBuffer)
  ) {
    return null;
  }
  try {
    const session = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<CompanionSession>;
    if (
      session.planId !== plan.id ||
      session.pinVersion !== plan.pin_version ||
      typeof session.name !== "string" ||
      session.name.length < 1 ||
      session.name.length > 40 ||
      typeof session.exp !== "number" ||
      session.exp <= Date.now()
    ) {
      return null;
    }
    return session as CompanionSession;
  } catch {
    return null;
  }
}

export function throttleKey(request: Request, planToken: string) {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip = forwarded?.split(",")[0]?.trim() || "unknown";
  return `${ip}:${planToken}`;
}

export function isCompanionThrottled(key: string) {
  cleanupFailures(key);
  return (failureAttempts.get(key)?.length ?? 0) >= 8;
}

export function recordCompanionFailure(key: string) {
  cleanupFailures(key);
  const attempts = failureAttempts.get(key) ?? [];
  attempts.push(Date.now());
  failureAttempts.set(key, attempts);
}

export function clearCompanionFailures(key: string) {
  failureAttempts.delete(key);
}

export async function delayFailedPinCheck() {
  await new Promise((resolve) => setTimeout(resolve, 350));
}

function companionSignature(payload: string, plan: PlanCompanionAuth) {
  if (!plan.pin_hash || !plan.pin_salt) return "";
  return createHmac(
    "sha256",
    `${plan.pin_hash}:${plan.pin_salt}`,
  )
    .update(payload)
    .digest("base64url");
}

function cleanupFailures(key: string) {
  const cutoff = Date.now() - 15 * 60 * 1000;
  const recent = (failureAttempts.get(key) ?? []).filter(
    (attempt) => attempt >= cutoff,
  );
  if (recent.length) failureAttempts.set(key, recent);
  else failureAttempts.delete(key);
}
