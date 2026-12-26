import "server-only";

import {
  createHmac,
  randomBytes,
  scryptSync,
  timingSafeEqual,
} from "node:crypto";
import { getClientIp } from "@/lib/rate-limit";
import { createServiceClient, hasServiceRoleConfig } from "@/lib/supabase/service";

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

const COMPANION_FAILURE_LIMIT = 8;
const COMPANION_WINDOW_SECONDS = 15 * 60;
const COMPANION_GLOBAL_TOKEN_FAILURE_LIMIT = 25;
const COMPANION_GLOBAL_TOKEN_WINDOW_SECONDS = 60 * 60;
const MAX_FALLBACK_KEYS = 2000;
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
  return `companion_pin:${getClientIp(request)}:${planToken}`;
}

function deriveGlobalTokenBucket(key: string): string | null {
  const firstColon = key.indexOf(":");
  const lastColon = key.lastIndexOf(":");
  if (firstColon <= 0 || lastColon <= firstColon) return null;
  const prefix = key.slice(0, firstColon);
  const token = key.slice(lastColon + 1);
  if (!token || token === "global") return null;
  return `${prefix}:global:${token}`;
}

async function isBucketThrottled(
  bucket: string,
  limit: number,
  windowSeconds: number,
): Promise<boolean> {
  if (hasServiceRoleConfig()) {
    try {
      const service = createServiceClient();
      const { data, error } = await service.rpc("check_rate_limit_count", {
        p_bucket: bucket,
        p_window_seconds: windowSeconds,
      });
      if (!error && typeof data === "number") {
        return data >= limit;
      }
    } catch (error) {
      console.error("Companion throttle check fallback triggered:", error);
    }
  }
  cleanupFailures(bucket, windowSeconds);
  return (failureAttempts.get(bucket)?.length ?? 0) >= limit;
}

async function recordBucketFailure(bucket: string, windowSeconds: number) {
  if (hasServiceRoleConfig()) {
    try {
      const service = createServiceClient();
      const { error } = await service.rpc("record_rate_limit_event", {
        p_bucket: bucket,
        p_window_seconds: windowSeconds,
      });
      if (!error) return;
    } catch (error) {
      console.error("Companion failure record fallback triggered:", error);
    }
  }
  cleanupFailures(bucket, windowSeconds);
  if (failureAttempts.size >= MAX_FALLBACK_KEYS) {
    pruneAllFailures();
  }
  const attempts = failureAttempts.get(bucket) ?? [];
  attempts.push(Date.now());
  failureAttempts.set(bucket, attempts);
}

async function clearBucketFailures(bucket: string) {
  if (hasServiceRoleConfig()) {
    try {
      const service = createServiceClient();
      await service.rpc("clear_rate_limit_bucket", { p_bucket: bucket });
    } catch (error) {
      console.error("Companion failure clear fallback triggered:", error);
    }
  }
  failureAttempts.delete(bucket);
}

export async function isCompanionThrottled(key: string) {
  const globalBucket = deriveGlobalTokenBucket(key);
  const checks = [
    isBucketThrottled(key, COMPANION_FAILURE_LIMIT, COMPANION_WINDOW_SECONDS),
  ];
  if (globalBucket) {
    checks.push(
      isBucketThrottled(
        globalBucket,
        COMPANION_GLOBAL_TOKEN_FAILURE_LIMIT,
        COMPANION_GLOBAL_TOKEN_WINDOW_SECONDS,
      ),
    );
  }
  const results = await Promise.all(checks);
  return results.some(Boolean);
}

export async function recordCompanionFailure(key: string) {
  const globalBucket = deriveGlobalTokenBucket(key);
  const ops = [recordBucketFailure(key, COMPANION_WINDOW_SECONDS)];
  if (globalBucket) {
    ops.push(
      recordBucketFailure(globalBucket, COMPANION_GLOBAL_TOKEN_WINDOW_SECONDS),
    );
  }
  await Promise.all(ops);
}

export async function clearCompanionFailures(key: string) {
  const globalBucket = deriveGlobalTokenBucket(key);
  const ops = [clearBucketFailures(key)];
  if (globalBucket) {
    ops.push(clearBucketFailures(globalBucket));
  }
  await Promise.all(ops);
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

function cleanupFailures(key: string, windowSeconds: number) {
  const cutoff = Date.now() - windowSeconds * 1000;
  const recent = (failureAttempts.get(key) ?? []).filter(
    (attempt) => attempt >= cutoff,
  );
  if (recent.length) failureAttempts.set(key, recent);
  else failureAttempts.delete(key);
}

function pruneAllFailures() {
  const cutoff = Date.now() - COMPANION_GLOBAL_TOKEN_WINDOW_SECONDS * 1000;
  for (const [existingKey, attempts] of failureAttempts.entries()) {
    const recent = attempts.filter((attempt) => attempt >= cutoff);
    if (recent.length) failureAttempts.set(existingKey, recent);
    else failureAttempts.delete(existingKey);
  }
}
