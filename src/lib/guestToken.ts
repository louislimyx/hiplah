import "server-only";

import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const GUEST_TOKEN_COOKIE = "hiplah_guest_token";
export const GUEST_TOKEN_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 24 * 365,
};

export function generateGuestToken() {
  return randomBytes(32).toString("hex");
}

export function hashGuestToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function guestTokenMatchesHash(
  token: string | null | undefined,
  storedHash: string | null | undefined,
) {
  if (!token || !storedHash || !/^[a-f0-9]{64}$/i.test(storedHash)) {
    return false;
  }

  const actual = Buffer.from(hashGuestToken(token), "hex");
  const expected = Buffer.from(storedHash, "hex");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}
