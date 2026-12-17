"use client";

import type { FxRatesResponse } from "@/lib/finance-types";

const RATES_STORAGE_KEY = "hiplah:finance:fx_rates_v1";
const PREFERRED_CURRENCY_KEY = "hiplah:finance:preferred_currency";
const QUICK_FOREIGN_CURRENCY_KEY = "hiplah:finance:quick_converter_currency";
const CLIENT_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours before re-checking server

let inFlightRatesPromise: Promise<FxRatesResponse | null> | null = null;

export function readCachedFxRates(): FxRatesResponse | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(RATES_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as {
      data?: FxRatesResponse;
      savedAt?: number;
    };
    if (
      parsed?.data &&
      typeof parsed.data.rates === "object" &&
      parsed.data.rates !== null
    ) {
      return parsed.data;
    }
  } catch {
    // ignore corrupted cache
  }
  return null;
}

export async function fetchLiveFxRates(
  forceRefresh = false,
): Promise<{ data: FxRatesResponse | null; fromCache: boolean }> {
  if (typeof window !== "undefined" && !forceRefresh) {
    try {
      const raw = window.localStorage.getItem(RATES_STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as {
          data?: FxRatesResponse;
          savedAt?: number;
        };
        if (
          parsed?.data &&
          typeof parsed.savedAt === "number" &&
          Date.now() - parsed.savedAt < CLIENT_CACHE_TTL_MS
        ) {
          return { data: parsed.data, fromCache: true };
        }
      }
    } catch {
      // ignore
    }
  }

  if (!inFlightRatesPromise || forceRefresh) {
    inFlightRatesPromise = fetch("/api/finance/rates", {
      cache: forceRefresh ? "no-store" : "default",
    })
      .then(async (res) => {
        if (!res.ok) return null;
        const json = (await res.json()) as FxRatesResponse;
        if (typeof window !== "undefined" && json?.rates) {
          try {
            window.localStorage.setItem(
              RATES_STORAGE_KEY,
              JSON.stringify({ data: json, savedAt: Date.now() }),
            );
          } catch {
            // ignore quota errors
          }
        }
        return json;
      })
      .catch(() => null)
      .finally(() => {
        inFlightRatesPromise = null;
      });
  }

  const fresh = await inFlightRatesPromise;
  if (fresh) return { data: fresh, fromCache: false };
  const fallback = readCachedFxRates();
  return { data: fallback, fromCache: true };
}

export function readStoredPreferredCurrency(fallback = "USD"): string {
  if (typeof window === "undefined") return fallback;
  try {
    return window.localStorage.getItem(PREFERRED_CURRENCY_KEY) || fallback;
  } catch {
    return fallback;
  }
}

export function writeStoredPreferredCurrency(code: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFERRED_CURRENCY_KEY, code);
  } catch {
    // ignore
  }
}

export function readStoredQuickForeignCurrency(fallback: string | null): string | null {
  if (typeof window === "undefined") return fallback;
  try {
    return window.localStorage.getItem(QUICK_FOREIGN_CURRENCY_KEY) || fallback;
  } catch {
    return fallback;
  }
}

export function writeStoredQuickForeignCurrency(code: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(QUICK_FOREIGN_CURRENCY_KEY, code);
  } catch {
    // ignore
  }
}

export async function saveCurrencyPreferences(payload: {
  preferred_currency?: string;
  quick_converter_currency?: string | null;
}) {
  if (payload.preferred_currency) {
    writeStoredPreferredCurrency(payload.preferred_currency);
  }
  if (payload.quick_converter_currency) {
    writeStoredQuickForeignCurrency(payload.quick_converter_currency);
  }
  try {
    await fetch("/api/finance/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // Offline or transient error: localStorage already updated
  }
}
