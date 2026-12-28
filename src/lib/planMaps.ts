import type { PlanDay, PlanStop } from "@/lib/plan-types";

export type LatLng = {
  lat: number;
  lng: number;
};

export type GoogleMapsPlaceInput = {
  name?: string | null;
  address?: string | null;
  lat?: number | null;
  lng?: number | null;
  existingUrl?: string | null;
};

export type GoogleMapsTravelMode =
  | "driving"
  | "walking"
  | "bicycling"
  | "transit";

export type OverviewStayPoint = {
  id: string;
  nightBadge: string;
  label: string;
  stayName: string;
  nightArea: string | null;
  dayIds: string[];
  dayNumbers: number[];
  lat: number;
  lng: number;
  mapsUrl: string;
};

export type OverviewStaySummary = {
  stays: OverviewStayPoint[];
  /** Geodesic route segments in GeoJSON [lng, lat] coordinate order. */
  routeSegments: Array<Array<[number, number]>>;
  directionsUrl: string | null;
};

const MAX_GOOGLE_MAPS_WAYPOINTS = 9;
const MAX_GOOGLE_MAPS_URL_LENGTH = 2048;

const LODGING_STOP_PATTERN =
  /\b(hotel|hostel|resort|inn|lodge|motel|airbnb|ryokan|villa|stay|check[- ]?in|accommodation|suites?|hyatt|hilton|marriott|sheraton|westin|intercontinental|accor|ibis|novotel|mercure|ritz|four seasons|parkroyal|shangri[- ]?la)\b/i;

export function isValidCoords(
  lat: number | null | undefined,
  lng: number | null | undefined,
): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180
  );
}

export function formatCoord(value: number): string {
  return Number(value.toFixed(5)).toString();
}

export function roundCoord(value: number, decimals = 6): number {
  const factor = 10 ** decimals;
  return Math.round(value * factor) / factor;
}

/**
 * Parses a raw "lat, lng" string (e.g., pasted from Google Maps right-click).
 */
export function parseCoordPair(raw: string): LatLng | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  const match = trimmed.match(
    /^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/,
  );
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!isValidCoords(lat, lng)) return null;
  return { lat: roundCoord(lat), lng: roundCoord(lng) };
}

/**
 * Zero-cost client-side coordinate extraction from Google Maps and common map URLs.
 * Supports:
 *  - !3d<lat>!4d<lng> (exact place pin; preferred over @lat,lng viewport center)
 *  - @<lat>,<lng>
 *  - ?q=<lat>,<lng> / &q=<lat>,<lng> / query=<lat>,<lng>
 *  - ?ll=<lat>,<lng> / &ll=<lat>,<lng>
 */
export function extractCoordsFromMapsUrl(
  rawUrl: string | null | undefined,
): LatLng | null {
  if (typeof rawUrl !== "string" || !rawUrl.trim()) return null;
  const input = rawUrl.trim();

  // 1. Exact pin inside Google Maps data parameter: !3d<lat>!4d<lng>
  const dataPinMatch = input.match(
    /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/,
  );
  if (dataPinMatch) {
    const lat = Number(dataPinMatch[1]);
    const lng = Number(dataPinMatch[2]);
    if (isValidCoords(lat, lng)) {
      return { lat: roundCoord(lat), lng: roundCoord(lng) };
    }
  }

  // 2. Query parameters q=, query=, ll=, center=, destination=
  try {
    const parsed = new URL(input);
    for (const key of ["q", "query", "ll", "center", "destination"]) {
      const value = parsed.searchParams.get(key);
      if (!value) continue;
      const coordMatch = value
        .trim()
        .match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/);
      if (coordMatch) {
        const lat = Number(coordMatch[1]);
        const lng = Number(coordMatch[2]);
        if (isValidCoords(lat, lng)) {
          return { lat: roundCoord(lat), lng: roundCoord(lng) };
        }
      }
    }
  } catch {
    // Fall through to regex matching for partial or unencoded URLs.
  }

  // 3. Regex fallback for q= / query= / ll= when URL constructor fails
  const paramFallback = input.match(
    /[?&](?:q|query|ll)=(-?\d{1,2}(?:\.\d+)?)(?:,|%2C)(-?\d{1,3}(?:\.\d+)?)(?:&|$)/i,
  );
  if (paramFallback) {
    const lat = Number(paramFallback[1]);
    const lng = Number(paramFallback[2]);
    if (isValidCoords(lat, lng)) {
      return { lat: roundCoord(lat), lng: roundCoord(lng) };
    }
  }

  // 4. Viewport coordinates: @<lat>,<lng>
  const atMatch = input.match(
    /@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/,
  );
  if (atMatch) {
    const lat = Number(atMatch[1]);
    const lng = Number(atMatch[2]);
    if (isValidCoords(lat, lng)) {
      return { lat: roundCoord(lat), lng: roundCoord(lng) };
    }
  }

  return null;
}

function isSafeHttpUrl(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const url = new URL(trimmed);
    if (url.protocol === "http:" || url.protocol === "https:") {
      return trimmed;
    }
  } catch {
    // Invalid URL
  }
  return null;
}

function isGoogleMapsUrl(urlStr: string): boolean {
  try {
    const { hostname, pathname } = new URL(urlStr);
    const host = hostname.toLowerCase();
    if (host === "maps.app.goo.gl" || host === "maps.google.com") return true;
    if (
      (host === "goo.gl" || host.endsWith(".google.com") || host === "google.com") &&
      (pathname.startsWith("/maps") || host.startsWith("maps."))
    ) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

const RESOLVABLE_GOOGLE_MAPS_HOSTS = new Set([
  "maps.app.goo.gl",
  "goo.gl",
  "maps.google.com",
  "www.google.com",
  "google.com",
]);

/**
 * Strict SSRF-safe allowlist for server-side Google Maps short-link resolution.
 * Accepts ONLY http/https URLs on allowlisted Google Maps hosts with no credentials
 * or custom ports. Rejects all other hosts, IP addresses, and non-maps paths on google.com/goo.gl.
 */
export function isAllowedGoogleMapsResolveUrl(
  rawUrl: string | null | undefined,
): URL | null {
  if (typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 2048) return null;
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;
  if (parsed.port && parsed.port !== "80" && parsed.port !== "443") return null;

  const host = parsed.hostname.toLowerCase();
  if (!RESOLVABLE_GOOGLE_MAPS_HOSTS.has(host)) return null;

  if (
    (host === "goo.gl" || host === "www.google.com" || host === "google.com") &&
    !parsed.pathname.startsWith("/maps")
  ) {
    return null;
  }

  return parsed;
}

/**
 * Returns true for mobile Google Maps short links (maps.app.goo.gl or goo.gl/maps)
 * that need server-side redirect resolution to extract coordinates.
 */
export function isGoogleMapsShortUrl(
  rawUrl: string | null | undefined,
): boolean {
  const parsed = isAllowedGoogleMapsResolveUrl(rawUrl);
  if (!parsed) return false;
  const host = parsed.hostname.toLowerCase();
  return host === "maps.app.goo.gl" || host === "goo.gl";
}

/**
 * Builds a clean Google Maps Universal URL (api=1) for a single place.
 * Preserves a valid existing Google Maps URL if provided.
 */
export function buildGoogleMapsPlaceUrl(
  input: GoogleMapsPlaceInput,
): string | null {
  const existing = isSafeHttpUrl(input.existingUrl);
  if (existing && isGoogleMapsUrl(existing)) {
    return existing;
  }

  if (isValidCoords(input.lat, input.lng)) {
    const coordQuery = `${formatCoord(input.lat!)},${formatCoord(input.lng!)}`;
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(coordQuery)}`;
  }

  const textQuery = [input.name?.trim(), input.address?.trim()]
    .filter((part): part is string => Boolean(part))
    .join(", ");

  if (!textQuery) {
    return existing;
  }

  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(textQuery)}`;
}

function formatStopForDirections(stop: GoogleMapsPlaceInput): string | null {
  if (isValidCoords(stop.lat, stop.lng)) {
    return `${formatCoord(stop.lat!)},${formatCoord(stop.lng!)}`;
  }
  const fromExisting = extractCoordsFromMapsUrl(stop.existingUrl);
  if (fromExisting) {
    return `${formatCoord(fromExisting.lat)},${formatCoord(fromExisting.lng)}`;
  }
  const textQuery = [stop.name?.trim(), stop.address?.trim()]
    .filter((part): part is string => Boolean(part))
    .join(", ");
  return textQuery || null;
}

function sampleWaypoints(waypoints: string[], maxCount: number): string[] {
  if (waypoints.length <= maxCount) return waypoints;
  if (maxCount <= 0) return [];
  if (maxCount === 1) return [waypoints[Math.floor(waypoints.length / 2)]];
  const sampled: string[] = [];
  for (let i = 0; i < maxCount; i += 1) {
    const idx = Math.round((i * (waypoints.length - 1)) / (maxCount - 1));
    sampled.push(waypoints[idx]);
  }
  return sampled;
}

function assembleDirectionsUrl(
  origin: string,
  destination: string,
  waypoints: string[],
  travelMode?: GoogleMapsTravelMode,
): string {
  const parts = [
    "api=1",
    `origin=${encodeURIComponent(origin)}`,
    `destination=${encodeURIComponent(destination)}`,
  ];
  if (waypoints.length > 0) {
    parts.push(`waypoints=${waypoints.map(encodeURIComponent).join("%7C")}`);
  }
  if (travelMode) {
    parts.push(`travelmode=${encodeURIComponent(travelMode)}`);
  }
  return `https://www.google.com/maps/dir/?${parts.join("&")}`;
}

/**
 * Builds a Google Maps Universal Directions URL (api=1) using | (%7C) delimiters,
 * compact 5-decimal coordinates, enforcing the 9-intermediate-waypoint cap and
 * 2,048-character URL safety limit gracefully.
 */
export function buildGoogleMapsDirectionsUrl(
  stops: GoogleMapsPlaceInput[],
  travelMode?: GoogleMapsTravelMode,
): string | null {
  const formatted: string[] = [];
  for (const stop of stops) {
    const token = formatStopForDirections(stop);
    if (!token) continue;
    if (formatted[formatted.length - 1] === token) continue;
    formatted.push(token);
  }

  if (formatted.length < 2) return null;

  let origin = formatted[0];
  let destination = formatted[formatted.length - 1];
  let intermediates = sampleWaypoints(
    formatted.slice(1, -1),
    MAX_GOOGLE_MAPS_WAYPOINTS,
  );

  let url = assembleDirectionsUrl(origin, destination, intermediates, travelMode);
  while (url.length > MAX_GOOGLE_MAPS_URL_LENGTH && intermediates.length > 0) {
    intermediates = sampleWaypoints(intermediates, intermediates.length - 1);
    url = assembleDirectionsUrl(origin, destination, intermediates, travelMode);
  }

  if (url.length > MAX_GOOGLE_MAPS_URL_LENGTH) {
    const maxEndpointLen = 400;
    origin = origin.slice(0, maxEndpointLen);
    destination = destination.slice(0, maxEndpointLen);
    url = assembleDirectionsUrl(origin, destination, [], travelMode);
  }

  return url;
}

/**
 * Great-circle distance in kilometers between two coordinates.
 */
export function haversineKm(a: LatLng, b: LatLng): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const sinDLat = Math.sin(dLat / 2);
  const sinDLng = Math.sin(dLng / 2);
  const h =
    sinDLat * sinDLat + Math.cos(lat1) * Math.cos(lat2) * sinDLng * sinDLng;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Builds a smooth geodesic polyline between two points in GeoJSON [lng, lat] order.
 */
export function buildGeodesicSegment(
  start: LatLng,
  end: LatLng,
  steps = 24,
): Array<[number, number]> {
  const distKm = haversineKm(start, end);
  if (distKm < 0.05) {
    return [
      [start.lng, start.lat],
      [end.lng, end.lat],
    ];
  }
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const toDeg = (rad: number) => (rad * 180) / Math.PI;
  const lat1 = toRad(start.lat);
  const lng1 = toRad(start.lng);
  const lat2 = toRad(end.lat);
  const lng2 = toRad(end.lng);

  const cosD =
    Math.sin(lat1) * Math.sin(lat2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.cos(lng2 - lng1);
  const d = Math.acos(Math.max(-1, Math.min(1, cosD)));

  if (!Number.isFinite(d) || d < 1e-6) {
    return [
      [start.lng, start.lat],
      [end.lng, end.lat],
    ];
  }

  const sinD = Math.sin(d);
  const coords: Array<[number, number]> = [];
  const count = Math.max(4, Math.min(steps, 48));

  for (let i = 0; i <= count; i += 1) {
    const f = i / count;
    const a = Math.sin((1 - f) * d) / sinD;
    const b = Math.sin(f * d) / sinD;
    const x =
      a * Math.cos(lat1) * Math.cos(lng1) +
      b * Math.cos(lat2) * Math.cos(lng2);
    const y =
      a * Math.cos(lat1) * Math.sin(lng1) +
      b * Math.cos(lat2) * Math.sin(lng2);
    const z = a * Math.sin(lat1) + b * Math.sin(lat2);
    const lat = toDeg(Math.atan2(z, Math.sqrt(x * x + y * y)));
    const lng = toDeg(Math.atan2(y, x));
    coords.push([roundCoord(lng, 5), roundCoord(lat, 5)]);
  }
  return coords;
}

export function resolveStopCoords(
  stop: Pick<PlanStop, "latitude" | "longitude" | "map_url">,
): LatLng | null {
  if (isValidCoords(stop.latitude, stop.longitude)) {
    return { lat: stop.latitude!, lng: stop.longitude! };
  }
  return extractCoordsFromMapsUrl(stop.map_url);
}

export function resolveDayStayCoords(
  day: Pick<PlanDay, "stay_latitude" | "stay_longitude" | "stay_map_url">,
): LatLng | null {
  if (isValidCoords(day.stay_latitude, day.stay_longitude)) {
    return { lat: day.stay_latitude!, lng: day.stay_longitude! };
  }
  return extractCoordsFromMapsUrl(day.stay_map_url);
}

function normalizeStayKey(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

function formatNightBadge(dayNumbers: number[]): string {
  if (dayNumbers.length === 0) return "N1";
  if (dayNumbers.length === 1) return `N${dayNumbers[0]}`;
  return `N${dayNumbers[0]}-${dayNumbers[dayNumbers.length - 1]}`;
}

/**
 * Aggregates chronological overnight accommodations from plan days (with fallback
 * to lodging/hotel stops when a day's stay coords are empty), merges consecutive
 * nights at the same stay, and builds geodesic route segments between stays.
 */
export function buildOverviewStayPoints(
  days: Array<
    Pick<
      PlanDay,
      | "id"
      | "day_number"
      | "sort_order"
      | "title"
      | "night_area"
      | "stay_name"
      | "stay_map_url"
      | "stay_latitude"
      | "stay_longitude"
    >
  >,
  stops: Array<
    Pick<
      PlanStop,
      | "id"
      | "day_id"
      | "title"
      | "address"
      | "map_url"
      | "notes"
      | "latitude"
      | "longitude"
      | "sort_order"
    >
  > = [],
): OverviewStaySummary {
  const orderedDays = [...days].sort(
    (a, b) => a.sort_order - b.sort_order || a.day_number - b.day_number,
  );

  type RawStay = {
    dayId: string;
    dayNumber: number;
    stayName: string;
    nightArea: string | null;
    lat: number;
    lng: number;
    existingUrl: string | null;
  };

  const rawStays: RawStay[] = [];

  for (const day of orderedDays) {
    const directCoords = resolveDayStayCoords(day);
    if (directCoords) {
      rawStays.push({
        dayId: day.id,
        dayNumber: day.day_number,
        stayName: day.stay_name?.trim() || day.night_area?.trim() || day.title,
        nightArea: day.night_area?.trim() || null,
        lat: directCoords.lat,
        lng: directCoords.lng,
        existingUrl: day.stay_map_url ?? null,
      });
      continue;
    }

    // Fallback: look for a lodging/hotel stop on this day with coordinates
    const dayStops = stops
      .filter((s) => s.day_id === day.id)
      .sort((a, b) => a.sort_order - b.sort_order);
    const lodgingStop = dayStops.find((s) => {
      const coords = resolveStopCoords(s);
      if (!coords) return false;
      const haystack = `${s.title} ${s.notes ?? ""}`;
      return LODGING_STOP_PATTERN.test(haystack);
    });
    if (lodgingStop) {
      const coords = resolveStopCoords(lodgingStop)!;
      rawStays.push({
        dayId: day.id,
        dayNumber: day.day_number,
        stayName:
          day.stay_name?.trim() || lodgingStop.title.trim() || day.title,
        nightArea: day.night_area?.trim() || null,
        lat: coords.lat,
        lng: coords.lng,
        existingUrl: day.stay_map_url ?? lodgingStop.map_url ?? null,
      });
    }
  }

  const merged: Array<
    Omit<OverviewStayPoint, "nightBadge" | "label" | "mapsUrl"> & {
      existingUrl: string | null;
    }
  > = [];

  for (const item of rawStays) {
    const prev = merged[merged.length - 1];
    const isSameStay =
      prev &&
      prev.dayNumbers[prev.dayNumbers.length - 1] === item.dayNumber - 1 &&
      (normalizeStayKey(prev.stayName) === normalizeStayKey(item.stayName) ||
        haversineKm(
          { lat: prev.lat, lng: prev.lng },
          { lat: item.lat, lng: item.lng },
        ) < 0.25);

    if (isSameStay) {
      prev.dayIds.push(item.dayId);
      prev.dayNumbers.push(item.dayNumber);
    } else {
      merged.push({
        id: `stay-${item.dayId}`,
        stayName: item.stayName,
        nightArea: item.nightArea,
        dayIds: [item.dayId],
        dayNumbers: [item.dayNumber],
        lat: item.lat,
        lng: item.lng,
        existingUrl: item.existingUrl,
      });
    }
  }

  const stays: OverviewStayPoint[] = merged.map((entry) => {
    const nightBadge = formatNightBadge(entry.dayNumbers);
    const shortPlace = entry.nightArea || entry.stayName;
    const mapsUrl =
      buildGoogleMapsPlaceUrl({
        name: entry.stayName,
        address: entry.nightArea,
        lat: entry.lat,
        lng: entry.lng,
        existingUrl: entry.existingUrl,
      }) ??
      `https://www.google.com/maps/search/?api=1&query=${formatCoord(entry.lat)},${formatCoord(entry.lng)}`;
    return {
      id: entry.id,
      nightBadge,
      label: `${nightBadge} · ${shortPlace}`,
      stayName: entry.stayName,
      nightArea: entry.nightArea,
      dayIds: entry.dayIds,
      dayNumbers: entry.dayNumbers,
      lat: entry.lat,
      lng: entry.lng,
      mapsUrl,
    };
  });

  const routeSegments: Array<Array<[number, number]>> = [];
  for (let i = 0; i < stays.length - 1; i += 1) {
    routeSegments.push(
      buildGeodesicSegment(
        { lat: stays[i].lat, lng: stays[i].lng },
        { lat: stays[i + 1].lat, lng: stays[i + 1].lng },
      ),
    );
  }

  const directionsUrl = buildGoogleMapsDirectionsUrl(
    stays.map((stay) => ({
      name: stay.stayName,
      lat: stay.lat,
      lng: stay.lng,
    })),
    "driving",
  );

  return { stays, routeSegments, directionsUrl };
}

export type MissingPinTarget =
  | {
      id: string;
      kind: "stay";
      dayId: string;
      label: string;
      existingUrl: string | null;
      queries: string[];
      fingerprint: string;
    }
  | {
      id: string;
      kind: "stop";
      stopId: string;
      dayId: string;
      label: string;
      existingUrl: string | null;
      queries: string[];
      fingerprint: string;
    };

function dedupeQueries(candidates: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of candidates) {
    const cleaned = (raw ?? "")
      .replace(/\s+/g, " ")
      .replace(/\s*,\s*,+/g, ",")
      .replace(/^,\s*|,\s*$/g, "")
      .trim();
    if (!cleaned || cleaned.length < 2) continue;
    const key = cleaned.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(cleaned);
  }
  return result;
}

function joinParts(parts: Array<string | null | undefined>): string {
  const cleaned: string[] = [];
  for (const part of parts) {
    const val = (part ?? "").trim();
    if (!val) continue;
    const lower = val.toLowerCase();
    if (cleaned.some((existing) => existing.toLowerCase().includes(lower))) {
      continue;
    }
    cleaned.push(val);
  }
  return cleaned.join(", ");
}

/**
 * Builds clean progressive geocoding fallback queries for a stay or stop,
 * avoiding overly long concatenated strings that return 0 hits on Photon.
 */
export function buildProgressiveGeocodeQueries(input: {
  kind: "stay" | "stop";
  title?: string | null;
  address?: string | null;
  nightArea?: string | null;
  country?: string | null;
}): string[] {
  const title = input.title?.trim() || "";
  const address = input.address?.trim() || "";
  const nightArea = input.nightArea?.trim() || "";
  const country = input.country?.trim() || "";

  if (input.kind === "stay") {
    return dedupeQueries([
      title ? joinParts([title, nightArea, country]) : null,
      title ? joinParts([title, country]) : null,
      nightArea ? joinParts([nightArea, country]) : null,
    ]);
  }

  // Stops: try exact address first, then cleaner title + area/country fallbacks
  const primaryTitle = title.split(/\s*(?:->|&)\s*/)[0]?.trim() || title;
  return dedupeQueries([
    address ? joinParts([address, country]) : null,
    address || null,
    title ? joinParts([title, nightArea, country]) : null,
    primaryTitle ? joinParts([primaryTitle, country]) : null,
  ]);
}

/**
 * Collects ONLY unpinned overnight stays (with a searchable stay name or night area)
 * for the Overview Map. Blank departure-day stays are never counted.
 */
export function collectOverviewMissingStayTargets(
  country: string | null | undefined,
  days: Array<
    Pick<
      PlanDay,
      | "id"
      | "day_number"
      | "sort_order"
      | "night_area"
      | "stay_name"
      | "stay_map_url"
      | "stay_latitude"
      | "stay_longitude"
    >
  >,
): MissingPinTarget[] {
  const orderedDays = [...days].sort(
    (a, b) => a.sort_order - b.sort_order || a.day_number - b.day_number,
  );
  const targets: MissingPinTarget[] = [];

  for (const day of orderedDays) {
    if (isValidCoords(day.stay_latitude, day.stay_longitude)) continue;
    const stayName = day.stay_name?.trim() || "";
    const nightArea = day.night_area?.trim() || "";
    const label = stayName || nightArea;
    if (!label) continue;

    const queries = buildProgressiveGeocodeQueries({
      kind: "stay",
      title: stayName || null,
      nightArea: nightArea || null,
      country,
    });
    if (queries.length === 0 && !day.stay_map_url?.trim()) continue;

    targets.push({
      id: `stay:${day.id}`,
      kind: "stay",
      dayId: day.id,
      label,
      existingUrl: day.stay_map_url?.trim() || null,
      queries,
      fingerprint: `${stayName}|${nightArea}|${day.stay_map_url?.trim() || ""}`,
    });
  }

  return targets;
}

/**
 * Collects ONLY unpinned stops for a single active day (typically 3-8 stops),
 * keeping Day Map auto-pinning fast and well within rate limits.
 */
export function collectDayMissingStopTargets(
  country: string | null | undefined,
  day: Pick<PlanDay, "id" | "night_area"> | null | undefined,
  stops: Array<
    Pick<
      PlanStop,
      | "id"
      | "day_id"
      | "title"
      | "address"
      | "map_url"
      | "latitude"
      | "longitude"
      | "sort_order"
    >
  >,
): MissingPinTarget[] {
  if (!day) return [];
  const dayStops = stops
    .filter((s) => s.day_id === day.id)
    .sort((a, b) => a.sort_order - b.sort_order);
  const targets: MissingPinTarget[] = [];

  for (const stop of dayStops) {
    if (isValidCoords(stop.latitude, stop.longitude)) continue;
    const title = stop.title?.trim() || "";
    const address = stop.address?.trim() || "";
    const label = title || address;
    if (!label) continue;

    const queries = buildProgressiveGeocodeQueries({
      kind: "stop",
      title: title || null,
      address: address || null,
      nightArea: day.night_area ?? null,
      country,
    });
    if (queries.length === 0 && !stop.map_url?.trim()) continue;

    targets.push({
      id: `stop:${stop.id}`,
      kind: "stop",
      stopId: stop.id,
      dayId: stop.day_id,
      label,
      existingUrl: stop.map_url?.trim() || null,
      queries,
      fingerprint: `${title}|${address}|${stop.map_url?.trim() || ""}`,
    });
  }

  return targets;
}

/**
 * Collects all unpinned stays and stops across the full plan.
 * Blank departure-day stays are never counted.
 */
export function collectMissingPinTargets(
  country: string | null | undefined,
  days: Array<
    Pick<
      PlanDay,
      | "id"
      | "day_number"
      | "sort_order"
      | "night_area"
      | "stay_name"
      | "stay_map_url"
      | "stay_latitude"
      | "stay_longitude"
    >
  >,
  stops: Array<
    Pick<
      PlanStop,
      | "id"
      | "day_id"
      | "title"
      | "address"
      | "map_url"
      | "latitude"
      | "longitude"
      | "sort_order"
    >
  >,
): MissingPinTarget[] {
  const orderedDays = [...days].sort(
    (a, b) => a.sort_order - b.sort_order || a.day_number - b.day_number,
  );
  const stayTargets = collectOverviewMissingStayTargets(country, orderedDays);
  const stopTargets = orderedDays.flatMap((day) =>
    collectDayMissingStopTargets(country, day, stops),
  );
  return [...stayTargets, ...stopTargets];
}

/**
 * Resolves a mobile Google Maps short link via our authenticated server endpoint.
 */
export async function resolveShortMapLinkViaApi(
  url: string,
): Promise<LatLng | null> {
  if (!isGoogleMapsShortUrl(url)) return null;
  try {
    const res = await fetch("/api/plans/resolve-map-link", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    if (!res.ok) return null;
    const payload = (await res.json()) as {
      lat?: number | null;
      lng?: number | null;
    };
    if (isValidCoords(payload.lat, payload.lng)) {
      return { lat: payload.lat!, lng: payload.lng! };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Geocodes progressive fallback queries via our authenticated server proxy
 * (Photon first, polite Nominatim fallback on the server).
 */
export async function geocodeQueriesViaApi(
  queries: string[],
): Promise<LatLng | null> {
  const cleaned = queries.map((q) => q.trim()).filter(Boolean).slice(0, 4);
  if (cleaned.length === 0) return null;
  try {
    const res = await fetch("/api/plans/geocode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ queries: cleaned }),
    });
    if (!res.ok) {
      if (process.env.NODE_ENV !== "production") {
        console.warn(`[planMaps] /api/plans/geocode HTTP ${res.status}`);
      }
      return null;
    }
    const payload = (await res.json()) as {
      lat?: number | null;
      lng?: number | null;
    };
    if (isValidCoords(payload.lat, payload.lng)) {
      return { lat: payload.lat!, lng: payload.lng! };
    }
    return null;
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.warn("[planMaps] /api/plans/geocode failed:", err);
    }
    return null;
  }
}

/**
 * Resolves coordinates for a missing pin target:
 * 1. Instant local extraction from existing map_url / stay_map_url ($0, 0 network)
 * 2. Server-side Google Maps short-link resolution (maps.app.goo.gl) if applicable
 * 3. Authenticated server-side geocode proxy (Photon -> Nominatim fallback)
 */
export async function resolveMissingPinCoords(
  target: Pick<MissingPinTarget, "existingUrl" | "queries">,
): Promise<LatLng | null> {
  const fromUrl = extractCoordsFromMapsUrl(target.existingUrl);
  if (fromUrl) return fromUrl;

  if (target.existingUrl && isGoogleMapsShortUrl(target.existingUrl)) {
    const resolved = await resolveShortMapLinkViaApi(target.existingUrl);
    if (resolved) return resolved;
  }

  return geocodeQueriesViaApi(target.queries);
}
