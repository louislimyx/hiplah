import "server-only";

import { createServiceClient, hasServiceRoleConfig } from "@/lib/supabase/service";

type RateLimitAction = "note" | "reaction" | "view" | "geocode";

type RateLimitRule = {
  limit: number;
  windowMs: number;
};

const rules: Record<RateLimitAction, RateLimitRule> = {
  note: { limit: 8, windowMs: 10 * 60 * 1000 },
  reaction: { limit: 30, windowMs: 60 * 1000 },
  view: { limit: 20, windowMs: 10 * 60 * 1000 },
  geocode: { limit: 60, windowMs: 60 * 1000 },
};

const MAX_FALLBACK_KEYS = 2000;
const requests = new Map<string, number[]>();

export function getClientIp(request: Request) {
  const vercelForwarded = request.headers.get("x-vercel-forwarded-for");
  const vercelIp = vercelForwarded?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp;

  const forwardedFor = request.headers.get("x-forwarded-for");
  const forwardedIp = forwardedFor?.split(",")[0]?.trim();
  if (forwardedIp) return forwardedIp;

  return request.headers.get("x-real-ip")?.trim() || "unknown";
}

export async function rateLimit(
  action: RateLimitAction,
  clientIp: string,
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const { limit, windowMs } = rules[action];
  const key = `${action}:${clientIp}`;

  if (hasServiceRoleConfig()) {
    try {
      const service = createServiceClient();
      const { data, error } = await service.rpc("consume_rate_limit", {
        p_bucket: key,
        p_limit: limit,
        p_window_seconds: Math.ceil(windowMs / 1000),
      });
      if (!error && data?.[0]) {
        return data[0].allowed
          ? { allowed: true }
          : {
              allowed: false,
              retryAfterSeconds: Math.max(1, data[0].retry_after_seconds),
            };
      }
    } catch (error) {
      console.error("Durable rate limit fallback triggered:", error);
    }
  }

  return rateLimitInMemory(key, limit, windowMs);
}

function rateLimitInMemory(
  key: string,
  limit: number,
  windowMs: number,
): { allowed: boolean; retryAfterSeconds?: number } {
  const now = Date.now();
  const windowStart = now - windowMs;

  if (requests.size >= MAX_FALLBACK_KEYS) {
    for (const [existingKey, timestamps] of requests.entries()) {
      const kept = timestamps.filter((timestamp) => timestamp > windowStart);
      if (kept.length === 0) requests.delete(existingKey);
      else requests.set(existingKey, kept);
    }
  }

  const recent = (requests.get(key) ?? []).filter(
    (timestamp) => timestamp > windowStart,
  );

  if (recent.length >= limit) {
    const retryAfterMs = windowMs - (now - recent[0]);
    requests.set(key, recent);
    return {
      allowed: false,
      retryAfterSeconds: Math.max(1, Math.ceil(retryAfterMs / 1000)),
    };
  }

  recent.push(now);
  requests.set(key, recent);
  return { allowed: true };
}
