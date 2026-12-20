"use client";

export const JSON_FETCH_TIMEOUT_MS = 20_000;
export const BINARY_FETCH_TIMEOUT_MS = 45_000;

export class OfflinePackStepError extends Error {
  readonly step: string;
  readonly reason: string;
  readonly rawName: string;
  readonly rawMessage: string;

  constructor(step: string, err: unknown, fallbackReason = "Unexpected error") {
    const rawName = err instanceof Error ? err.name || "Error" : "Error";
    const rawMessage =
      err instanceof Error
        ? err.message || fallbackReason
        : typeof err === "string" && err.trim()
          ? err.trim()
          : fallbackReason;

    const reason = simplifyErrorReason(rawName, rawMessage, fallbackReason);
    super(`Stopped at: ${step} · ${reason}`);
    this.name = "OfflinePackStepError";
    this.step = step;
    this.reason = reason;
    this.rawName = rawName;
    this.rawMessage = rawMessage;
  }
}

function simplifyErrorReason(
  rawName: string,
  rawMessage: string,
  fallbackReason: string,
): string {
  const lower = rawMessage.toLowerCase();
  if (lower.includes("offline storage timed out") || (lower.includes("storage") && lower.includes("timed out"))) {
    return "Offline storage timed out";
  }
  if (rawName === "TimeoutError" || rawName === "AbortError" || lower.includes("timed out")) {
    return "Request timed out";
  }
  if (lower.includes("busy in another tab") || lower.includes("blocked")) {
    return "Storage blocked by another tab";
  }
  if (lower.includes("quota") || lower.includes("disk") || lower.includes("storage is full")) {
    return "Device storage is full";
  }
  if (lower.includes("failed to fetch") || lower.includes("networkerror") || lower.includes("load failed")) {
    return "Network connection lost";
  }
  if (rawMessage.length > 90) {
    return `${rawMessage.slice(0, 87)}...`;
  }
  return rawMessage || fallbackReason;
}

/**
 * Older Android Chrome (< 103) does not support AbortSignal.timeout().
 * Use a manual AbortController + setTimeout and always clean up the timer.
 */
export async function fetchWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = JSON_FETCH_TIMEOUT_MS,
): Promise<Response> {
  const hasAbortController = typeof AbortController !== "undefined";
  const controller = hasAbortController ? new AbortController() : null;
  let timedOut = false;

  const timer = setTimeout(() => {
    timedOut = true;
    try {
      controller?.abort();
    } catch {
      // ignore abort errors
    }
  }, timeoutMs);

  try {
    const response = await fetch(url, {
      ...init,
      ...(controller ? { signal: controller.signal } : {}),
    });
    return response;
  } catch (err) {
    if (timedOut || (err instanceof Error && err.name === "AbortError")) {
      const timeoutErr = new Error("Request timed out");
      timeoutErr.name = "TimeoutError";
      throw timeoutErr;
    }
    throw err;
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchJsonWithTimeout<T>(
  url: string,
  init: RequestInit = {},
  timeoutMs: number = JSON_FETCH_TIMEOUT_MS,
): Promise<T> {
  const res = await fetchWithTimeout(url, init, timeoutMs);

  if (!res.ok) {
    if (res.status === 401 || res.status === 403) {
      throw new Error("Session expired. Sign in again and retry.");
    }
    throw new Error(`Server returned HTTP ${res.status}`);
  }

  const contentType = (res.headers.get("content-type") || "").toLowerCase();
  if (!contentType.includes("application/json")) {
    throw new Error("Unexpected response format (expected JSON)");
  }

  return (await res.json()) as T;
}

export function createSafeUuid(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.getRandomValues === "function"
  ) {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, "0"));
    return `${hex.slice(0, 4).join("")}-${hex.slice(4, 6).join("")}-${hex
      .slice(6, 8)
      .join("")}-${hex.slice(8, 10).join("")}-${hex.slice(10, 16).join("")}`;
  }
  return `offline-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
