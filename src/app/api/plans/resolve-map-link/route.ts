import { createClient } from "@/lib/supabase/server";
import { readJson } from "@/lib/plans";
import {
  extractCoordsFromMapsUrl,
  isAllowedGoogleMapsResolveUrl,
} from "@/lib/planMaps";
import { rateLimit } from "@/lib/rate-limit";

const RESOLVE_USER_AGENT = "hiplah-plan/1.0 (https://hiplah.com; admin@hiplah.com)";
const MAX_REDIRECT_HOPS = 5;
const HOP_TIMEOUT_MS = 4500;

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
      { error: "Too many link resolution requests. Please wait a moment." },
      {
        status: 429,
        headers: limit.retryAfterSeconds
          ? { "Retry-After": String(limit.retryAfterSeconds) }
          : undefined,
      },
    );
  }

  const input = await readJson(request);
  if (!input || typeof input.url !== "string") {
    return Response.json({ error: "A Google Maps URL is required." }, { status: 400 });
  }

  const initialUrl = isAllowedGoogleMapsResolveUrl(input.url);
  if (!initialUrl) {
    return Response.json(
      { error: "Only Google Maps links (maps.app.goo.gl, goo.gl/maps, google.com/maps) can be resolved." },
      { status: 400 },
    );
  }

  // Fast path: coordinates are already present in the submitted URL
  const direct = extractCoordsFromMapsUrl(initialUrl.href);
  if (direct) {
    return Response.json({
      lat: direct.lat,
      lng: direct.lng,
      resolvedUrl: initialUrl.href,
    });
  }

  let currentUrl = initialUrl;

  for (let hop = 0; hop < MAX_REDIRECT_HOPS; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), HOP_TIMEOUT_MS);
    try {
      const response = await fetch(currentUrl.href, {
        method: "GET",
        redirect: "manual",
        signal: controller.signal,
        headers: {
          "User-Agent": RESOLVE_USER_AGENT,
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.8",
        },
      });
      // Immediately cancel response body so we never download large HTML payloads
      void response.body?.cancel();

      const location = response.headers.get("location");
      if (
        response.status >= 300 &&
        response.status < 400 &&
        location
      ) {
        let nextRaw: string;
        try {
          nextRaw = new URL(location, currentUrl.href).href;
        } catch {
          break;
        }

        const nextAllowed = isAllowedGoogleMapsResolveUrl(nextRaw);
        if (!nextAllowed) {
          // Stop safely if a redirect points outside our strict Google Maps allowlist
          break;
        }

        currentUrl = nextAllowed;
        const extracted = extractCoordsFromMapsUrl(currentUrl.href);
        if (extracted) {
          return Response.json({
            lat: extracted.lat,
            lng: extracted.lng,
            resolvedUrl: currentUrl.href,
          });
        }
        continue;
      }

      // Non-redirect response: check final URL one more time
      const extracted = extractCoordsFromMapsUrl(currentUrl.href);
      if (extracted) {
        return Response.json({
          lat: extracted.lat,
          lng: extracted.lng,
          resolvedUrl: currentUrl.href,
        });
      }
      break;
    } catch {
      break;
    } finally {
      clearTimeout(timer);
    }
  }

  return Response.json({
    lat: null,
    lng: null,
    resolvedUrl: currentUrl.href,
  });
}
