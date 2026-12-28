import { createClient } from "@/lib/supabase/server";
import { readJson } from "@/lib/plans";
import {
  detectExplicitCountry,
  selectBestGeocodeCandidate,
  type GeocodeCandidate,
  type GeocodeValidationContext,
  type LatLng,
} from "@/lib/planMaps";
import { rateLimit } from "@/lib/rate-limit";

const GEOCODE_USER_AGENT = "hiplah-plan/1.0 (https://hiplah.com; admin@hiplah.com)";
const PROVIDER_TIMEOUT_MS = 4500;
const CANDIDATE_LIMIT = 5;

async function fetchPhoton(
  query: string,
  context: GeocodeValidationContext,
): Promise<LatLng | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query)}&limit=${CANDIDATE_LIMIT}`,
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
    const features = Array.isArray(payload?.features) ? payload.features : [];
    const candidates: GeocodeCandidate[] = [];
    for (const feature of features) {
      const coords = feature?.geometry?.coordinates;
      const props = feature?.properties ?? {};
      if (
        Array.isArray(coords) &&
        coords.length >= 2 &&
        typeof coords[0] === "number" &&
        typeof coords[1] === "number"
      ) {
        candidates.push({
          lat: coords[1],
          lng: coords[0],
          name: typeof props.name === "string" ? props.name : null,
          country: typeof props.country === "string" ? props.country : null,
          osmKey: typeof props.osm_key === "string" ? props.osm_key : null,
          osmValue: typeof props.osm_value === "string" ? props.osm_value : null,
          type: typeof props.type === "string" ? props.type : null,
        });
      }
    }
    return selectBestGeocodeCandidate(candidates, context);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchNominatim(
  query: string,
  context: GeocodeValidationContext,
): Promise<LatLng | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=${CANDIDATE_LIMIT}&q=${encodeURIComponent(query)}`,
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
    const items = Array.isArray(payload) ? payload : [];
    const candidates: GeocodeCandidate[] = [];
    for (const item of items) {
      const lat = Number(item?.lat);
      const lng = Number(item?.lon);
      candidates.push({
        lat,
        lng,
        name: typeof item?.name === "string" ? item.name : null,
        country:
          typeof item?.address?.country === "string"
            ? item.address.country
            : null,
        osmKey: typeof item?.category === "string" ? item.category : null,
        osmValue: typeof item?.type === "string" ? item.type : null,
        type: typeof item?.addresstype === "string" ? item.addresstype : null,
      });
    }
    return selectBestGeocodeCandidate(candidates, context);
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
    return Response.json(
      { error: "At least one search query is required." },
      { status: 400 },
    );
  }

  const requestedExpectedCountry =
    typeof input.expectedCountry === "string" && input.expectedCountry.trim()
      ? input.expectedCountry.trim().slice(0, 100)
      : null;
  const isBroadStay = input.isBroadStay === true;

  // 1. Try Photon first across progressive fallback queries (limit=5 + validation)
  for (const query of queries) {
    const expectedCountry =
      detectExplicitCountry(query) ?? requestedExpectedCountry;
    const hit = await fetchPhoton(query, { expectedCountry, isBroadStay });
    if (hit) {
      return Response.json({ lat: hit.lat, lng: hit.lng, provider: "photon" });
    }
  }

  // 2. Polite Nominatim fallback (at most 2 cleanest queries, limit=5 + validation)
  for (const query of queries.slice(0, 2)) {
    const expectedCountry =
      detectExplicitCountry(query) ?? requestedExpectedCountry;
    const hit = await fetchNominatim(query, { expectedCountry, isBroadStay });
    if (hit) {
      return Response.json({
        lat: hit.lat,
        lng: hit.lng,
        provider: "nominatim",
      });
    }
  }

  return Response.json({ lat: null, lng: null, provider: null });
}
