import type { FxRatesResponse } from "@/lib/finance-types";

const RATES_URL = "https://open.er-api.com/v6/latest/USD";
const CACHE_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

// Module-level fallback cache for resilience if upstream fails or during warm lambda reuse
let cachedRates: { data: FxRatesResponse; fetchedAt: number } | null = null;

export async function GET() {
  const now = Date.now();
  if (cachedRates && now - cachedRates.fetchedAt < CACHE_TTL_MS) {
    return Response.json(cachedRates.data, {
      headers: {
        "Cache-Control": "public, s-maxage=43200, stale-while-revalidate=3600",
      },
    });
  }

  try {
    const upstream = await fetch(RATES_URL, {
      next: { revalidate: 43200 },
    });
    if (!upstream.ok) {
      throw new Error(`Upstream FX API returned ${upstream.status}`);
    }
    const payload = (await upstream.json()) as {
      result?: string;
      base_code?: string;
      time_last_update_utc?: string;
      rates?: Record<string, number>;
    };
    if (
      payload.result !== "success" ||
      !payload.rates ||
      typeof payload.rates !== "object"
    ) {
      throw new Error("Unexpected FX API payload");
    }

    const sanitizedRates: Record<string, number> = {};
    for (const [code, rate] of Object.entries(payload.rates)) {
      if (typeof rate === "number" && Number.isFinite(rate) && rate > 0) {
        sanitizedRates[code.toUpperCase()] = rate;
      }
    }
    sanitizedRates.USD = 1;

    const responseData: FxRatesResponse = {
      base: "USD",
      rates: sanitizedRates,
      updatedAt: payload.time_last_update_utc ?? new Date().toISOString(),
      attribution: "Rates by Exchange Rate API",
    };

    cachedRates = { data: responseData, fetchedAt: now };

    return Response.json(responseData, {
      headers: {
        "Cache-Control": "public, s-maxage=43200, stale-while-revalidate=3600",
      },
    });
  } catch (error) {
    if (cachedRates) {
      return Response.json(cachedRates.data, {
        headers: {
          "Cache-Control": "public, s-maxage=300, stale-while-revalidate=3600",
        },
      });
    }
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to fetch live exchange rates.",
      },
      { status: 502 },
    );
  }
}
