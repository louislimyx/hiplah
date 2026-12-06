type RateLimitAction = "note" | "reaction" | "view";

type RateLimitRule = {
  limit: number;
  windowMs: number;
};

const rules: Record<RateLimitAction, RateLimitRule> = {
  note: { limit: 8, windowMs: 10 * 60 * 1000 },
  reaction: { limit: 30, windowMs: 60 * 1000 },
  view: { limit: 20, windowMs: 10 * 60 * 1000 },
};

const requests = new Map<string, number[]>();

export function getClientIp(request: Request) {
  const forwardedFor = request.headers.get("x-forwarded-for");
  return forwardedFor?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
}

export function rateLimit(
  action: RateLimitAction,
  clientIp: string,
): { allowed: boolean; retryAfterSeconds?: number } {
  const { limit, windowMs } = rules[action];
  const key = `${action}:${clientIp}`;
  const now = Date.now();
  const windowStart = now - windowMs;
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
