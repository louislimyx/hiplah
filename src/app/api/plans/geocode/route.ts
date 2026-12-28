import { createClient } from "@/lib/supabase/server";
import { readJson } from "@/lib/plans";
import { isValidCoords, roundCoord, type LatLng } from "@/lib/planMaps";
import { rateLimit } from "@/lib/rate-limit";

const GEOCODE_USER_AGENT = "hiplah-plan/1.0 (https://hiplah.com; admin@hiplah.com)";
const PROVIDER_TIMEOUT_MS = 4500;

async function fetchPhoton(query: string): Promise<LatLng | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=1`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent": GEOCODE_USER_AGENT,
          Accept: "application/json",
        },
      },
    );
    if (!res.ok) return null;
    const payload = await res.json();
    const coords = payload?.features?.[0]?.geometry?.coordinates;
    if (
      Array.isArray(coords) &&
      coords.length >= 2 &&
      typeof coords[0] === "number" &&
      typeof coords[1] === "number" &&
      isValidCoords(coords[1], coords[0])
    ) {
      return { lat: roundCoord(coords[1]), lng: roundCoord(coords[0]) };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNominatim(query: string): Promise<LatLng | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=${encodeURIComponent(query)}`,
      {
        signal: controller.signal,
        headers: {
          "User-Agent": GEOCODE_USER_AGENT,
          Accept: "application/json",
        },
      },
    );
    if (!res.ok) return null;
    const payload = await res.json();
    const first = Array.isArray(payload) ? payload[0] : null;
    const lat = first ? Number(first.lat) : Number.NaN;
    const lng = first ? Number(first.lon) : Number.NaN;
    if (isValidCoords(lat, lng)) {
      return { lat: roundCoord(lat), lng: roundCoord(lng) };
    }
    return null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const limit = await rateLimit("geocode", user.id);
  if (!limit.allowed) {
    return Response.json(
      { error: "Too many lookup requests. Please wait a moment and try again." },
      {
        status: 429,
        headers: limit.retryAfterSeconds
          ? { "Retry-After": String(limit.retryAfterSeconds) }
          : undefined,
      },
    );
  }

  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const rawQueries: string[] = [];
  if (Array.isArray(input.queries)) {
    for (const item of input.queries) {
      if (typeof item === "string" && item.trim()) {
        rawQueries.push(item.trim().slice(0, 200));
      }
    }
  } else if (typeof input.query === "string" && input.query.trim()) {
    rawQueries.push(input.query.trim().slice(0, 200));
  }

  const queries = [...new Set(rawQueries)].slice(0, 4);
  if (queries.length === 0) {
    return Response.json({ error: "At least one search query is required." }, { status: 400 });
  }

  // 1. Try Photon first across progressive fallback queries
  for (const query of queries) {
    const hit = await fetchPhoton(query);
    if (hit) {
      return Response.json({ lat: hit.lat, lng: hit.lng, provider: "photon" });
    }
  }

  // 2. Polite Nominatim fallback (at most 2 cleanest queries)
  for (const query of queries.slice(0, 2)) {
    const hit = await fetchNominatim(query);
    if (hit) {
      return Response.json({ lat: hit.lat, lng: hit.lng, provider: "nominatim" });
    }
  }

  return Response.json({ lat: null, lng: null, provider: null });
}
