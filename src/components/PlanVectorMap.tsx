"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as maplibregl from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
import { haversineKm, isValidCoords, roundCoord } from "@/lib/planMaps";

const MAPLIBRE_WORKER_URL = "/maplibre-gl-worker.mjs";
let workerConfigured = false;

function ensureMapLibreWorker() {
  if (workerConfigured || typeof window === "undefined") return;
  try {
    maplibregl.setWorkerUrl(MAPLIBRE_WORKER_URL);
    workerConfigured = true;
  } catch {
    // Ignore if already configured in another chunk
  }
}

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
  /** Optional extra action rendered in the map header (e.g. Owner "Auto-pin missing"). */
  headerAction?: ReactNode;
  /** Optional inline feedback banner rendered right below the map header (e.g. Auto-pin summary). */
  headerNotice?: ReactNode;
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

function sanitizeSegments(
  segments: Array<Array<[number, number]>>,
): Array<Array<[number, number]>> {
  return segments
    .map((seg) =>
      seg.filter(
        (pt): pt is [number, number] =>
          Array.isArray(pt) &&
          pt.length === 2 &&
          isValidCoords(pt[1], pt[0]),
      ),
    )
    .filter((seg) => seg.length >= 2);
}

function buildRouteGeoJson(
  segments: Array<Array<[number, number]>>,
): GeoJSON.FeatureCollection<GeoJSON.LineString> {
  return {
    type: "FeatureCollection",
    features: sanitizeSegments(segments).map((coordinates) => ({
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
          typeof pt[1] === "number" &&
          isValidCoords(pt[1], pt[0]),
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

function fitMapToPins(
  map: maplibregl.Map,
  pins: PlanMapPin[],
  mode: "overview" | "day",
) {
  if (pins.length === 0) return;
  const singleZoom = mode === "overview" ? 11 : 14;
  const multiMaxZoom = mode === "overview" ? 12 : 15;

  if (pins.length === 1) {
    map.jumpTo({
      center: [pins[0].lng, pins[0].lat],
      zoom: singleZoom,
    });
    return;
  }

  const bounds = new maplibregl.LngLatBounds();
  for (const pin of pins) {
    bounds.extend([pin.lng, pin.lat]);
  }
  const sw = bounds.getSouthWest();
  const ne = bounds.getNorthEast();
  const isZeroArea =
    Math.abs(sw.lng - ne.lng) < 1e-5 && Math.abs(sw.lat - ne.lat) < 1e-5;
  if (isZeroArea) {
    map.jumpTo({
      center: [pins[0].lng, pins[0].lat],
      zoom: singleZoom,
    });
  } else {
    map.fitBounds(bounds, {
      padding: { top: 46, right: 46, bottom: 46, left: 46 },
      maxZoom: multiMaxZoom,
      duration: 0,
    });
  }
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
  headerAction,
  headerNotice,
  focusedPinId,
  focusSeq,
  routeProfile = "driving",
  emptyMessage = "Add coordinates or paste a Google Maps link to show pins on this map.",
  ariaLabel,
}: PlanVectorMapProps) {
  const [theme, setTheme] = useState<MapTheme>("bright");
  const [isMaximized, setIsMaximized] = useState(false);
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
  const appliedThemeRef = useRef<MapTheme>(theme);
  const segmentsRef = useRef<Array<Array<[number, number]>>>([]);

  const validPins = useMemo(
    () => pins.filter((pin) => isValidCoords(pin.lat, pin.lng)),
    [pins],
  );
  const validPinsRef = useRef<PlanMapPin[]>(validPins);

  useEffect(() => {
    validPinsRef.current = validPins;
  }, [validPins]);

  const stopPins = useMemo(
    () => validPins.filter((pin) => pin.kind === "stop"),
    [validPins],
  );

  const osrmEligible = useMemo(
    () => mode === "day" && canUseOsrm(stopPins),
    [mode, stopPins],
  );

  const osrmKey = useMemo(
    () => (osrmEligible ? buildOsrmCacheKey(stopPins, routeProfile) : null),
    [osrmEligible, stopPins, routeProfile],
  );

  // Compute direct fallback segments for day mode ([lng, lat] order)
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

  const [isVisible, setIsVisible] = useState(
    () => typeof IntersectionObserver === "undefined",
  );
  const shouldInitMap = isVisible || isMaximized;

  // Defer WebGL initialization and OSRM fetching until map enters near-viewport or is maximized
  useEffect(() => {
    if (shouldInitMap || !containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    if (rect.top < window.innerHeight + 240 && rect.bottom > -240) {
      queueMicrotask(() => setIsVisible(true));
      return;
    }
    if (typeof IntersectionObserver === "undefined") {
      queueMicrotask(() => setIsVisible(true));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) {
          setIsVisible(true);
          observer.disconnect();
        }
      },
      { rootMargin: "240px 0px" },
    );
    observer.observe(containerRef.current);
    return () => observer.disconnect();
  }, [shouldInitMap]);

  // Fetch OSRM road/walking polyline in day mode (with 3s timeout, cache, and instant fallback)
  useEffect(() => {
    if (!shouldInitMap || !osrmKey) return;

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
  }, [shouldInitMap, osrmKey, stopPins, routeProfile]);

  // Mount & strictly dispose MapLibre GL JS instance
  useEffect(() => {
    if (!shouldInitMap || validPins.length === 0 || !containerRef.current) return;

    ensureMapLibreWorker();

    const container = containerRef.current;
    const markers = markersRef.current;
    const initialZoom = mode === "overview" ? 11 : 14;
    let map: maplibregl.Map | null = null;

    try {
      map = new maplibregl.Map({
        container,
        style: STYLE_URLS[themeRef.current],
        center: [validPins[0].lng, validPins[0].lat],
        zoom: initialZoom,
        cooperativeGestures: true,
        attributionControl: false,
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
    appliedThemeRef.current = themeRef.current;
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      "bottom-right",
    );

    const rafId = window.requestAnimationFrame(() => {
      map?.resize();
    });

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      resizeObserver = new ResizeObserver(() => {
        map?.resize();
      });
      resizeObserver.observe(container);
    }

    const handleLoad = () => {
      if (!map) return;
      map.resize();
      setTileNotice(null);
      upsertRouteLayers(map, segmentsRef.current, mode, themeRef.current);
    };

    const handleError = (event: { error?: { message?: string } }) => {
      const msg = event?.error?.message ?? "";
      if (msg.includes("AbortError") || msg.includes("aborted")) return;
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        setTileNotice(
          "Map tiles unavailable offline. Outbound Google Maps links remain ready.",
        );
        return;
      }
      setTileNotice(
        "Map tiles could not load right now. Outbound Google Maps links remain ready.",
      );
    };

    map.on("load", handleLoad);
    map.on("error", handleError);

    return () => {
      window.cancelAnimationFrame(rafId);
      resizeObserver?.disconnect();
      for (const marker of markers.values()) {
        marker.remove();
      }
      markers.clear();
      map?.off("load", handleLoad);
      map?.off("error", handleError);
      map?.remove();
      mapRef.current = null;
    };
    // Intentionally recreate map only when visibility, pin presence, or mode changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldInitMap, validPins.length === 0, mode]);

  // Switch Bright / Dark basemap style ONLY when theme actually changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || appliedThemeRef.current === theme) return;
    appliedThemeRef.current = theme;
    const targetStyle = STYLE_URLS[theme];
    map.once("style.load", () => {
      setTileNotice(null);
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

  // Lock body scroll and support Escape key while maximized
  useEffect(() => {
    if (!isMaximized) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.stopPropagation();
        setIsMaximized(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown, true);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", handleKeyDown, true);
    };
  }, [isMaximized]);

  // Toggle cooperative gestures + resize & re-fit bounds smoothly when maximize changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (isMaximized) {
      map.cooperativeGestures?.disable();
    } else {
      map.cooperativeGestures?.enable();
    }

    const syncLayout = () => {
      if (!mapRef.current) return;
      mapRef.current.resize();
      fitMapToPins(mapRef.current, validPinsRef.current, mode);
    };

    const rafId = window.requestAnimationFrame(syncLayout);
    const fallbackTimer = window.setTimeout(syncLayout, 120);
    return () => {
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(fallbackTimer);
    };
  }, [isMaximized, mode]);

  // Sync markers and fit bounds whenever pins change
  useEffect(() => {
    const map = mapRef.current;
    if (!map || validPins.length === 0) return;

    for (const marker of markersRef.current.values()) {
      marker.remove();
    }
    markersRef.current.clear();

    for (const pin of validPins) {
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
    }

    fitMapToPins(map, validPins, mode);
    map.resize();
  }, [validPins, mode]);

  // Focus & open popup when a stop's map-pin button is clicked
  useEffect(() => {
    if (!focusedPinId || !mapRef.current) return;
    const pin = validPins.find((item) => item.id === focusedPinId);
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
  }, [focusedPinId, focusSeq, validPins]);

  if (validPins.length === 0) {
    return (
      <div className="plan-map-empty-wrap">
        <div className="plan-map-empty" role="status">
          <span>{emptyMessage}</span>
          <div className="plan-map-header-actions">
            {headerAction}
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
        {headerNotice && (
          <div className="plan-map-header-notice" role="status">
            {headerNotice}
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      {isMaximized && (
        <div
          className="plan-map-backdrop"
          aria-hidden="true"
          onClick={() => setIsMaximized(false)}
        />
      )}
      <div
        className={`plan-map-card plan-map-card-${mode}${isMaximized ? " is-maximized" : ""}`}
        data-map-theme={theme}
        data-maximized={isMaximized ? "true" : "false"}
        role={isMaximized ? "dialog" : undefined}
        aria-modal={isMaximized ? true : undefined}
        aria-label={isMaximized ? `${heading} full-screen map` : undefined}
      >
      <div className="plan-map-header">
        <div className="plan-map-header-copy">
          <strong>{heading}</strong>
          {summary && <small>{summary}</small>}
        </div>
        <div className="plan-map-header-actions">
          {!isMaximized && headerAction}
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
          <button
            type="button"
            className="plan-map-maximize-btn"
            aria-label={
              isMaximized ? "Exit full-screen map" : `Maximize ${heading}`
            }
            title={isMaximized ? "Close full-screen" : "Maximize"}
            onClick={() => setIsMaximized((prev) => !prev)}
          >
            {isMaximized ? (
              <>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4 4l8 8M12 4l-8 8" />
                </svg>
                <span>Close</span>
              </>
            ) : (
              <>
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M10 2h4v4M6 14H2v-4M14 2l-4.5 4.5M2 14l4.5-4.5" />
                </svg>
                <span>Maximize</span>
              </>
            )}
          </button>
        </div>
      </div>

      {headerNotice && (
        <div className="plan-map-header-notice" role="status">
          {headerNotice}
        </div>
      )}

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

      <div className="plan-map-attribution">
        <span>Map:</span>{" "}
        <a
          href="https://openfreemap.org"
          target="_blank"
          rel="noopener noreferrer"
        >
          OpenFreeMap
        </a>
        {" · "}
        <a
          href="https://www.openmaptiles.org/"
          target="_blank"
          rel="noopener noreferrer"
        >
          OpenMapTiles
        </a>
        {" · "}
        <a
          href="https://www.openstreetmap.org/copyright"
          target="_blank"
          rel="noopener noreferrer"
        >
          © OpenStreetMap
        </a>
      </div>
      </div>
    </>
  );
}
