"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { haversineKm, roundCoord } from "@/lib/planMaps";

export type PlanMapPin = {
  id: string;
  lat: number;
  lng: number;
  badge: string;
  title: string;
  subtitle?: string | null;
  meta?: string | null;
  mapsUrl: string | null;
  kind: "stop" | "stay";
};

export type PlanVectorMapProps = {
  mode: "overview" | "day";
  pins: PlanMapPin[];
  /** Precomputed GeoJSON [lng, lat] segments (used in overview mode). */
  routeSegments?: Array<Array<[number, number]>>;
  /** Header title shown above the map frame. */
  heading: string;
  /** Optional subtitle/count shown beside the heading. */
  summary?: string;
  /** Primary outbound Google Maps directions URL (Open Stay Route / Navigate Day). */
  directionsUrl?: string | null;
  directionsLabel?: string;
  /** When set, smoothly pans to and opens the popup for the matching pin. */
  focusedPinId?: string | null;
  focusSeq?: number;
  /** OSRM routing profile for day mode. */
  routeProfile?: "driving" | "foot";
  /** Optional empty-state message when no pins have coordinates. */
  emptyMessage?: string;
  /** Optional test/accessibility identifier. */
  ariaLabel?: string;
};

type MapTheme = "bright" | "dark";

const STYLE_URLS: Record<MapTheme, string> = {
  bright: "https://tiles.openfreemap.org/styles/bright",
  dark: "https://tiles.openfreemap.org/styles/dark",
};

const ROUTE_SOURCE_ID = "hiplah-plan-route-source";
const ROUTE_CASING_LAYER_ID = "hiplah-plan-route-casing";
const ROUTE_LINE_LAYER_ID = "hiplah-plan-route-line";

const OSRM_MEMORY_CACHE = new Map<string, Array<[number, number]>>();
const OSRM_SESSION_PREFIX = "hiplah_osrm_v1:";
const MAX_OSRM_SEGMENT_KM = 600;
const OSRM_TIMEOUT_MS = 3000;

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildPopupHtml(pin: PlanMapPin): string {
  const parts: string[] = [];
  if (pin.meta) {
    parts.push(`<p class="plan-map-popup-meta">${escapeHtml(pin.meta)}</p>`);
  }
  parts.push(`<h4 class="plan-map-popup-title">${escapeHtml(pin.title)}</h4>`);
  if (pin.subtitle) {
    parts.push(`<p class="plan-map-popup-sub">${escapeHtml(pin.subtitle)}</p>`);
  }
  if (pin.mapsUrl) {
    parts.push(
      `<a class="plan-map-popup-link" href="${escapeHtml(pin.mapsUrl)}" target="_blank" rel="noopener noreferrer">Open in Google Maps ↗</a>`,
    );
  }
  return `<div class="plan-map-popup-body">${parts.join("")}</div>`;
}

function buildRouteGeoJson(
  segments: Array<Array<[number, number]>>,
): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  return {
    type: "FeatureCollection",
    features: segments
      .filter((seg) => seg.length >= 2)
      .map((coordinates) => ({
        type: "Feature" as const,
        properties: {},
        geometry: {
          type: "LineString" as const,
          coordinates,
        },
      })),
  };
}

function buildOsrmCacheKey(
  stopPins: PlanMapPin[],
  profile: "driving" | "foot",
): string {
  const coordKey = stopPins
    .map((p) => `${roundCoord(p.lng, 4)},${roundCoord(p.lat, 4)}`)
    .join(";");
  return `${profile}:${coordKey}`;
}

function readCachedOsrm(key: string): Array<[number, number]> | null {
  const fromMem = OSRM_MEMORY_CACHE.get(key);
  if (fromMem) return fromMem;
  try {
    const raw = window.sessionStorage.getItem(`${OSRM_SESSION_PREFIX}${key}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      Array.isArray(parsed) &&
      parsed.length >= 2 &&
      parsed.every(
        (pt) =>
          Array.isArray(pt) &&
          pt.length === 2 &&
          typeof pt[0] === "number" &&
          typeof pt[1] === "number",
      )
    ) {
      const coords = parsed as Array<[number, number]>;
      OSRM_MEMORY_CACHE.set(key, coords);
      return coords;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

function writeCachedOsrm(key: string, coords: Array<[number, number]>): void {
  OSRM_MEMORY_CACHE.set(key, coords);
  try {
    window.sessionStorage.setItem(
      `${OSRM_SESSION_PREFIX}${key}`,
      JSON.stringify(coords),
    );
  } catch {
    // Ignore storage quota errors
  }
}

function canUseOsrm(stopPins: PlanMapPin[]): boolean {
  if (stopPins.length < 2) return false;
  if (typeof navigator !== "undefined" && navigator.onLine === false) {
    return false;
  }
  for (let i = 0; i < stopPins.length - 1; i += 1) {
    const dist = haversineKm(
      { lat: stopPins[i].lat, lng: stopPins[i].lng },
      { lat: stopPins[i + 1].lat, lng: stopPins[i + 1].lng },
    );
    if (dist > MAX_OSRM_SEGMENT_KM) return false;
  }
  return true;
}

function upsertRouteLayers(
  map: maplibregl.Map,
  segments: Array<Array<[number, number]>>,
  mode: "overview" | "day",
  theme: MapTheme,
) {
  if (!map.isStyleLoaded()) return;
  const data = buildRouteGeoJson(segments);
  const existing = map.getSource(ROUTE_SOURCE_ID) as
    | maplibregl.GeoJSONSource
    | undefined;

  if (existing) {
    existing.setData(data);
    return;
  }

  map.addSource(ROUTE_SOURCE_ID, {
    type: "geojson",
    data,
  });

  const casingColor =
    theme === "bright" ? "rgba(255, 255, 255, 0.92)" : "rgba(18, 18, 18, 0.85)";
  const lineColor =
    mode === "overview"
      ? theme === "bright"
        ? "#9e471b"
        : "#e4c28d"
      : theme === "bright"
        ? "#181817"
        : "#e8dfc8";

  map.addLayer({
    id: ROUTE_CASING_LAYER_ID,
    type: "line",
    source: ROUTE_SOURCE_ID,
    layout: {
      "line-join": "round",
      "line-cap": "round",
    },
    paint: {
      "line-color": casingColor,
      "line-width": mode === "overview" ? 5.5 : 6,
      "line-opacity": 0.95,
    },
  });

  map.addLayer({
    id: ROUTE_LINE_LAYER_ID,
    type: "line",
    source: ROUTE_SOURCE_ID,
    layout: {
      "line-join": "round",
      "line-cap": "round",
    },
    paint: {
      "line-color": lineColor,
      "line-width": mode === "overview" ? 2.75 : 3.25,
      "line-opacity": 0.96,
      ...(mode === "overview" ? { "line-dasharray": [2.2, 1.8] } : {}),
    },
  });
}

export default function PlanVectorMap({
  mode,
  pins,
  routeSegments,
  heading,
  summary,
  directionsUrl,
  directionsLabel = "Open in Google Maps",
  focusedPinId,
  focusSeq,
  routeProfile = "driving",
  emptyMessage = "Add coordinates or paste a Google Maps link to show pins on this map.",
  ariaLabel,
}: PlanVectorMapProps) {
  const [theme, setTheme] = useState<MapTheme>("bright");
  const [tileNotice, setTileNotice] = useState<string | null>(() =>
    typeof navigator !== "undefined" && navigator.onLine === false
      ? "Map tiles unavailable offline. Outbound Google Maps links remain ready."
      : null,
  );
  const [osrmRoute, setOsrmRoute] = useState<{
    key: string;
    coords: Array<[number, number]>;
  } | null>(null);

  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const markersRef = useRef<Map<string, maplibregl.Marker>>(new Map());
  const themeRef = useRef<MapTheme>(theme);
  const segmentsRef = useRef<Array<Array<[number, number]>>>([]);

  const stopPins = useMemo(
    () => pins.filter((pin) => pin.kind === "stop"),
    [pins],
  );

  const osrmEligible = useMemo(
    () => mode === "day" && canUseOsrm(stopPins),
    [mode, stopPins],
  );

  const osrmKey = useMemo(
    () => (osrmEligible ? buildOsrmCacheKey(stopPins, routeProfile) : null),
    [osrmEligible, stopPins, routeProfile],
  );

  // Compute direct fallback segments for day mode
  const fallbackDaySegments = useMemo<Array<Array<[number, number]>>>(() => {
    if (mode !== "day" || stopPins.length < 2) return [];
    return [stopPins.map((pin) => [pin.lng, pin.lat] as [number, number])];
  }, [mode, stopPins]);

  // Effective route segments passed to MapLibre
  const activeSegments = useMemo<Array<Array<[number, number]>>>(() => {
    if (mode === "overview") return routeSegments ?? [];
    if (osrmKey && osrmRoute?.key === osrmKey && osrmRoute.coords.length >= 2) {
      return [osrmRoute.coords];
    }
    return fallbackDaySegments;
  }, [mode, routeSegments, osrmKey, osrmRoute, fallbackDaySegments]);

  useEffect(() => {
    themeRef.current = theme;
  }, [theme]);

  useEffect(() => {
    segmentsRef.current = activeSegments;
  }, [activeSegments]);

  // Online / offline status listener
  useEffect(() => {
    const handleOffline = () => {
      setTileNotice(
        "Map tiles unavailable offline. Outbound Google Maps links remain ready.",
      );
    };
    const handleOnline = () => {
      setTileNotice(null);
    };
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  // Fetch OSRM road/walking polyline in day mode (with 3s timeout, cache, and instant fallback)
  useEffect(() => {
    if (!osrmKey) return;

    const cached = readCachedOsrm(osrmKey);
    if (cached) {
      let active = true;
      queueMicrotask(() => {
        if (active) setOsrmRoute({ key: osrmKey, coords: cached });
      });
      return () => {
        active = false;
      };
    }

    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), OSRM_TIMEOUT_MS);

    const coordStr = stopPins
      .map((p) => `${roundCoord(p.lng, 5)},${roundCoord(p.lat, 5)}`)
      .join(";");
    const url = `https://router.project-osrm.org/route/v1/${routeProfile}/${coordStr}?overview=full&geometries=geojson`;

    fetch(url, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : null))
      .then((payload) => {
        const coords = payload?.routes?.[0]?.geometry?.coordinates;
        if (Array.isArray(coords) && coords.length >= 2) {
          const typed = coords as Array<[number, number]>;
          writeCachedOsrm(osrmKey, typed);
          setOsrmRoute({ key: osrmKey, coords: typed });
        }
      })
      .catch(() => {
        // Silently keep the direct stop-to-stop polyline fallback.
      })
      .finally(() => {
        window.clearTimeout(timer);
      });

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [osrmKey, stopPins, routeProfile]);

  // Mount & strictly dispose MapLibre GL JS instance
  useEffect(() => {
    if (pins.length === 0 || !containerRef.current) return;

    const markers = markersRef.current;
    let map: maplibregl.Map | null = null;
    try {
      map = new maplibregl.Map({
        container: containerRef.current,
        style: STYLE_URLS[themeRef.current],
        center: [pins[0].lng, pins[0].lat],
        zoom: 12,
        cooperativeGestures: true,
        attributionControl: { compact: true },
      });
    } catch {
      queueMicrotask(() => {
        setTileNotice(
          "Interactive map preview is unavailable on this browser. Outbound Google Maps links remain ready.",
        );
      });
      return;
    }

    mapRef.current = map;
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "bottom-right",
    );

    const handleLoad = () => {
      if (!map) return;
      upsertRouteLayers(map, segmentsRef.current, mode, themeRef.current);
    };

    const handleError = () => {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setTileNotice(
          "Map tiles unavailable offline. Outbound Google Maps links remain ready.",
        );
      }
    };

    map.on("load", handleLoad);
    map.on("error", handleError);

    return () => {
      for (const marker of markers.values()) {
        marker.remove();
      }
      markers.clear();
      map?.off("load", handleLoad);
      map?.off("error", handleError);
      map?.remove();
      mapRef.current = null;
    };
    // Intentionally recreate map only when pin presence toggles or mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pins.length === 0, mode]);

  // Switch Bright / Dark basemap style cleanly and re-add route layers on style.load
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const targetStyle = STYLE_URLS[theme];
    map.once("style.load", () => {
      upsertRouteLayers(map, segmentsRef.current, mode, theme);
    });
    map.setStyle(targetStyle);
  }, [theme, mode]);

  // Sync route GeoJSON whenever segments update (e.g. OSRM finishes or day changes)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    if (map.isStyleLoaded()) {
      upsertRouteLayers(map, activeSegments, mode, theme);
    } else {
      const onStyleLoad = () => {
        upsertRouteLayers(map, activeSegments, mode, theme);
      };
      map.once("style.load", onStyleLoad);
      return () => {
        map.off("style.load", onStyleLoad);
      };
    }
  }, [activeSegments, mode, theme]);

  // Sync markers and fit bounds whenever pins change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || pins.length === 0) return;

    for (const marker of markersRef.current.values()) {
      marker.remove();
    }
    markersRef.current.clear();

    const bounds = new maplibregl.LngLatBounds();

    for (const pin of pins) {
      const el = document.createElement("button");
      el.type = "button";
      el.className = `plan-map-pin plan-map-pin-${pin.kind}`;
      el.setAttribute("aria-label", `${pin.badge}: ${pin.title}`);
      el.textContent = pin.badge;

      const popup = new maplibregl.Popup({
        offset: 18,
        closeButton: true,
        closeOnClick: true,
        maxWidth: "240px",
        className: "plan-map-popup",
      }).setHTML(buildPopupHtml(pin));

      const marker = new maplibregl.Marker({
        element: el,
        anchor: "center",
      })
        .setLngLat([pin.lng, pin.lat])
        .setPopup(popup)
        .addTo(map);

      markersRef.current.set(pin.id, marker);
      bounds.extend([pin.lng, pin.lat]);
    }

    if (pins.length === 1) {
      map.jumpTo({
        center: [pins[0].lng, pins[0].lat],
        zoom: 14.5,
      });
    } else {
      map.fitBounds(bounds, {
        padding: { top: 46, right: 46, bottom: 46, left: 46 },
        maxZoom: 15,
        duration: 0,
      });
    }
  }, [pins]);

  // Focus & open popup when a stop's map-pin button is clicked
  useEffect(() => {
    if (!focusedPinId || !mapRef.current) return;
    const pin = pins.find((item) => item.id === focusedPinId);
    const marker = markersRef.current.get(focusedPinId);
    if (!pin || !marker) return;

    const map = mapRef.current;
    map.easeTo({
      center: [pin.lng, pin.lat],
      zoom: Math.max(map.getZoom(), 14.5),
      duration: 450,
    });

    for (const [id, other] of markersRef.current.entries()) {
      if (id !== focusedPinId && other.getPopup()?.isOpen()) {
        other.togglePopup();
      }
    }
    if (!marker.getPopup()?.isOpen()) {
      marker.togglePopup();
    }
  }, [focusedPinId, focusSeq, pins]);

  if (pins.length === 0) {
    return (
      <div className="plan-map-empty" role="status">
        <span>{emptyMessage}</span>
        {directionsUrl && (
          <a
            href={directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="plan-map-directions-btn"
          >
            {directionsLabel} ↗
          </a>
        )}
      </div>
    );
  }

  return (
    <div
      className={`plan-map-card plan-map-card-${mode}`}
      data-map-theme={theme}
    >
      <div className="plan-map-header">
        <div className="plan-map-header-copy">
          <strong>{heading}</strong>
          {summary && <small>{summary}</small>}
        </div>
        <div className="plan-map-header-actions">
          {directionsUrl && (
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="plan-map-directions-btn"
            >
              {directionsLabel} ↗
            </a>
          )}
        </div>
      </div>

      <div className="plan-map-frame">
        <div
          ref={containerRef}
          className="plan-map-canvas"
          role="region"
          aria-label={ariaLabel ?? heading}
        />

        <div
          className="plan-map-theme-toggle"
          role="group"
          aria-label="Map style"
        >
          <button
            type="button"
            className={theme === "bright" ? "is-active" : ""}
            aria-pressed={theme === "bright"}
            onClick={() => setTheme("bright")}
          >
            Bright
          </button>
          <button
            type="button"
            className={theme === "dark" ? "is-active" : ""}
            aria-pressed={theme === "dark"}
            onClick={() => setTheme("dark")}
          >
            Dark
          </button>
        </div>

        {tileNotice && (
          <div className="plan-map-notice" role="status">
            {tileNotice}
          </div>
        )}
      </div>
    </div>
  );
}
