"use client";

import { geoNaturalEarth1, geoPath } from "d3-geo";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { createPortal } from "react-dom";
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type WheelEvent as ReactWheelEvent,
} from "react";
import { feature } from "topojson-client";
import type { GeometryCollection, Topology } from "topojson-specification";
import worldAtlas from "world-atlas/countries-110m.json";
import { assignChapterColors } from "@/config/brandPalette";
import { resolveChapterGeo } from "@/lib/chapterGeo";
import { formatDateRange } from "@/lib/dates";

export type MapChapter = {
  id: string;
  title: string;
  coverUrl: string | null;
  startDate: string | null;
  endDate: string | null;
  city: string | null;
  region: string | null;
  country: string | null;
  href: string;
};

type RegionName = "World" | "Asia" | "Oceania" | "Europe" | "Americas" | "Africa";
type ViewTransform = { x: number; y: number; k: number };
type MappedChapter = MapChapter & {
  coords: [number, number];
  locationLabel: string;
};
type PinCluster = {
  id: string;
  x: number;
  y: number;
  chapters: MappedChapter[];
};
type PointerPosition = { x: number; y: number };
type GestureState =
  | {
      mode: "pan";
      last: PointerPosition;
      origin: PointerPosition;
      transform: ViewTransform;
      moved: boolean;
    }
  | {
      mode: "pinch";
      distance: number;
      midpoint: PointerPosition;
      transform: ViewTransform;
    };

const REGIONS: RegionName[] = [
  "World",
  "Asia",
  "Oceania",
  "Europe",
  "Americas",
  "Africa",
];
const REGION_BOUNDS: Record<
  Exclude<RegionName, "World">,
  [[number, number], [number, number]]
> = {
  Asia: [[35, 0], [155, 58]],
  Oceania: [[108, -48], [180, 5]],
  Europe: [[-25, 34], [45, 72]],
  Americas: [[-170, -58], [-30, 72]],
  Africa: [[-25, -38], [55, 38]],
};
const INITIAL_TRANSFORM: ViewTransform = { x: 0, y: 0, k: 1 };

export default function ChaptersMapModal({
  isOpen,
  onClose,
  chapters,
}: {
  isOpen: boolean;
  onClose: () => void;
  chapters: MapChapter[];
}) {
  const router = useRouter();
  const isClient = useSyncExternalStore(
    subscribeToClient,
    getClientSnapshot,
    getServerSnapshot,
  );
  const viewportRef = useRef<HTMLDivElement>(null);
  const activePointersRef = useRef(new Map<number, PointerPosition>());
  const gestureRef = useRef<GestureState | null>(null);
  const transformRef = useRef(INITIAL_TRANSFORM);
  const [size, setSize] = useState({ width: 760, height: 410 });
  const [transform, setTransform] = useState(INITIAL_TRANSFORM);
  const [activeRegion, setActiveRegion] = useState<RegionName>("World");
  const [dragging, setDragging] = useState(false);
  const [selectedClusterId, setSelectedClusterId] = useState<string | null>(null);
  const [hoveredClusterId, setHoveredClusterId] = useState<string | null>(null);

  const geography = useMemo(() => {
    const topology = worldAtlas as unknown as Topology<{
      countries: GeometryCollection<{ name: string }>;
    }>;
    const countries = feature<{ name: string }>(
      topology,
      topology.objects.countries,
    );
    if (countries.type !== "FeatureCollection") return null;
    return {
      type: "FeatureCollection" as const,
      features: countries.features.filter(
        (country) => country.properties?.name !== "Antarctica",
      ),
    };
  }, []);
  const projection = useMemo(() => {
    const next = geoNaturalEarth1();
    if (geography) {
      next.fitExtent(
        [
          [16, 12],
          [size.width - 16, size.height - 12],
        ],
        geography,
      );
    }
    return next;
  }, [geography, size.height, size.width]);
  const path = useMemo(() => geoPath(projection), [projection]);
  const mappedChapters = useMemo(
    () =>
      chapters
        .map((chapter) => {
          const location = resolveChapterGeo({
            city: chapter.city,
            region: chapter.region,
            country: chapter.country,
          });
          return location
            ? {
                ...chapter,
                coords: location.coords,
                locationLabel: location.label,
              }
            : null;
        })
        .filter((chapter): chapter is MappedChapter => Boolean(chapter))
        .sort(compareMapChapters),
    [chapters],
  );
  const chapterColors = useMemo(
    () => {
      const colors = assignChapterColors(
        chapters.filter((chapter) => chapter.startDate).map((chapter) => ({
          id: chapter.id,
          event_date: chapter.startDate,
          end_date: chapter.endDate,
        })),
      );
      const undatedColors = assignChapterColors(
        chapters
          .filter((chapter) => !chapter.startDate)
          .map((chapter) => ({
            id: chapter.id,
            event_date: "9999-01-01",
            end_date: "9999-01-01",
          })),
      );
      undatedColors.forEach((color, id) => colors.set(id, color));
      return colors;
    },
    [chapters],
  );
  const basePoints = useMemo(
    () =>
      mappedChapters.flatMap((chapter) => {
        const projected = projection(chapter.coords);
        return projected
          ? [{ chapter, x: projected[0], y: projected[1] }]
          : [];
      }),
    [mappedChapters, projection],
  );
  const clusters = useMemo(
    () => clusterPoints(basePoints, transform, 34),
    [basePoints, transform],
  );
  const selectedCluster =
    clusters.find((cluster) => cluster.id === selectedClusterId) ?? null;
  const unlocatedCount = chapters.length - mappedChapters.length;

  useEffect(() => {
    if (!isOpen) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const resize = () => {
      const bounds = viewport.getBoundingClientRect();
      setSize({
        width: Math.max(300, Math.round(bounds.width)),
        height: Math.max(280, Math.round(bounds.height)),
      });
    };
    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return;
    queueMicrotask(() => {
      transformRef.current = INITIAL_TRANSFORM;
      activePointersRef.current.clear();
      gestureRef.current = null;
      setTransform(INITIAL_TRANSFORM);
      setDragging(false);
      setActiveRegion("World");
      setSelectedClusterId(null);
      setHoveredClusterId(null);
    });
  }, [chapters, isOpen]);

  useEffect(() => {
    transformRef.current = transform;
  }, [transform]);

  if (!isOpen || !isClient || !geography) return null;

  function applyTransform(next: ViewTransform) {
    transformRef.current = next;
    setTransform(next);
  }

  function zoomAt(factor: number, centerX = size.width / 2, centerY = size.height / 2) {
    const current = transformRef.current;
    const k = clamp(current.k * factor, 1, 8);
    const ratio = k / current.k;
    applyTransform({
      k,
      x: centerX - (centerX - current.x) * ratio,
      y: centerY - (centerY - current.y) * ratio,
    });
    setSelectedClusterId(null);
  }

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    zoomAt(
      event.deltaY > 0 ? 0.88 : 1.14,
      event.clientX - bounds.left,
      event.clientY - bounds.top,
    );
  }

  function handlePointerDown(event: ReactPointerEvent<SVGSVGElement>) {
    event.currentTarget.setPointerCapture(event.pointerId);
    const point = toViewportPoint(event, event.currentTarget);
    activePointersRef.current.set(event.pointerId, point);
    if (activePointersRef.current.size === 1) {
      gestureRef.current = {
        mode: "pan",
        last: point,
        origin: point,
        transform: transformRef.current,
        moved: false,
      };
    } else if (activePointersRef.current.size === 2) {
      const [first, second] = [...activePointersRef.current.values()];
      gestureRef.current = {
        mode: "pinch",
        distance: Math.max(pointerDistance(first, second), 1),
        midpoint: pointerMidpoint(first, second),
        transform: transformRef.current,
      };
      setDragging(true);
      setSelectedClusterId(null);
    }
  }

  function handlePointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    if (!activePointersRef.current.has(event.pointerId)) return;
    const point = toViewportPoint(event, event.currentTarget);
    activePointersRef.current.set(event.pointerId, point);
    const gesture = gestureRef.current;
    if (!gesture) return;

    if (activePointersRef.current.size >= 2) {
      const [first, second] = [...activePointersRef.current.values()];
      const distance = Math.max(pointerDistance(first, second), 1);
      const midpoint = pointerMidpoint(first, second);
      const pinch =
        gesture.mode === "pinch"
          ? gesture
          : {
              mode: "pinch" as const,
              distance,
              midpoint,
              transform: transformRef.current,
            };
      const nextK = clamp(
        pinch.transform.k * (distance / pinch.distance),
        1,
        8,
      );
      const ratio = nextK / pinch.transform.k;
      const next = {
        k: nextK,
        x:
          midpoint.x -
          (pinch.midpoint.x - pinch.transform.x) * ratio,
        y:
          midpoint.y -
          (pinch.midpoint.y - pinch.transform.y) * ratio,
      };
      applyTransform(next);
      gestureRef.current = {
        mode: "pinch",
        distance,
        midpoint,
        transform: next,
      };
      setDragging(true);
      return;
    }

    if (gesture.mode !== "pan") return;
    const distanceFromOrigin = Math.hypot(
      point.x - gesture.origin.x,
      point.y - gesture.origin.y,
    );
    if (!gesture.moved && distanceFromOrigin < 5) return;
    const next = {
      ...gesture.transform,
      x:
        gesture.transform.x +
        point.x -
        gesture.origin.x,
      y:
        gesture.transform.y +
        point.y -
        gesture.origin.y,
    };
    applyTransform(next);
    gestureRef.current = {
      ...gesture,
      last: point,
      moved: true,
    };
    setDragging(true);
  }

  function handlePointerUp(event: ReactPointerEvent<SVGSVGElement>) {
    activePointersRef.current.delete(event.pointerId);
    if (activePointersRef.current.size === 1) {
      const remaining = [...activePointersRef.current.values()][0];
      gestureRef.current = {
        mode: "pan",
        last: remaining,
        origin: remaining,
        transform: transformRef.current,
        moved: true,
      };
      setDragging(false);
      return;
    }
    if (activePointersRef.current.size >= 2) {
      const [first, second] = [...activePointersRef.current.values()];
      gestureRef.current = {
        mode: "pinch",
        distance: Math.max(pointerDistance(first, second), 1),
        midpoint: pointerMidpoint(first, second),
        transform: transformRef.current,
      };
      return;
    }
    gestureRef.current = null;
    setDragging(false);
  }

  function jumpToRegion(region: RegionName) {
    setActiveRegion(region);
    setSelectedClusterId(null);
    if (region === "World") {
      applyTransform(INITIAL_TRANSFORM);
      return;
    }
    const [[minLon, minLat], [maxLon, maxLat]] = REGION_BOUNDS[region];
    const points = [
      projection([minLon, minLat]),
      projection([maxLon, maxLat]),
    ];
    if (!points[0] || !points[1]) return;
    const width = Math.abs(points[1][0] - points[0][0]);
    const height = Math.abs(points[1][1] - points[0][1]);
    const k = clamp(
      Math.min((size.width - 100) / width, (size.height - 70) / height),
      1.25,
      7,
    );
    const centerX = (points[0][0] + points[1][0]) / 2;
    const centerY = (points[0][1] + points[1][1]) / 2;
    applyTransform({
      k,
      x: size.width / 2 - centerX * k,
      y: size.height / 2 - centerY * k,
    });
  }

  function openChapter(chapter: MappedChapter) {
    onClose();
    router.push(chapter.href);
  }

  function selectCluster(cluster: PinCluster) {
    if (cluster.chapters.length === 1) {
      openChapter(cluster.chapters[0]);
      return;
    }
    setSelectedClusterId(cluster.id);
  }

  return createPortal(
    <div className="chapters-map-backdrop" onClick={onClose}>
      <section
        className="chapters-map-shell"
        role="dialog"
        aria-modal="true"
        aria-labelledby="chapters-map-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="chapters-map-card">
          <header className="chapters-map-header">
            <div>
              <p className="chapter-kicker">Photo atlas</p>
              <h2 id="chapters-map-title">Chapters Map</h2>
              <p>
                {mappedChapters.length} mapped{" "}
                {mappedChapters.length === 1 ? "chapter" : "chapters"}
                {unlocatedCount > 0 && (
                  <span> · {unlocatedCount} without a location</span>
                )}
              </p>
            </div>
            <div className="chapters-map-header-controls">
              <div className="chapters-map-regions" aria-label="Map region">
                {REGIONS.map((region) => (
                  <button
                    className={activeRegion === region ? "chapters-map-region-active" : ""}
                    type="button"
                    key={region}
                    onClick={() => jumpToRegion(region)}
                  >
                    {region}
                  </button>
                ))}
              </div>
              <button
                className="chapters-map-close"
                type="button"
                aria-label="Close map"
                onClick={onClose}
              >
                <span aria-hidden="true">×</span>
              </button>
            </div>
          </header>

          <div
            className={`chapters-map-viewport ${dragging ? "chapters-map-dragging" : ""}`}
            ref={viewportRef}
            onWheel={handleWheel}
          >
            <svg
              className="chapters-map-svg"
              viewBox={`0 0 ${size.width} ${size.height}`}
              aria-label="World map"
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
            >
              <g
                style={{
                  transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.k})`,
                }}
              >
                {geography.features.map((country, index) => (
                  <path
                    key={`${country.properties?.name ?? "country"}-${index}`}
                    d={path(country) ?? undefined}
                  />
                ))}
              </g>
            </svg>

            <div className="chapters-map-pins">
              {clusters.map((cluster) => {
                const primary = cluster.chapters[0];
                const color = chapterColors.get(primary.id);
                const selected = selectedClusterId === cluster.id;
                const hovered = hoveredClusterId === cluster.id;
                return (
                  <button
                    className={[
                      "chapters-map-pin",
                      selected ? "chapters-map-pin-selected" : "",
                      hovered ? "chapters-map-pin-hovered" : "",
                    ].filter(Boolean).join(" ")}
                    type="button"
                    key={cluster.id}
                    style={{
                      left: cluster.x,
                      top: cluster.y,
                      borderColor: color,
                      color,
                    }}
                    aria-label={
                      cluster.chapters.length === 1
                        ? `Open ${primary.title} in ${primary.locationLabel}`
                        : `${cluster.chapters.length} chapters near ${primary.locationLabel}`
                    }
                    onMouseEnter={() => setHoveredClusterId(cluster.id)}
                    onMouseLeave={() => setHoveredClusterId(null)}
                    onFocus={() => setHoveredClusterId(cluster.id)}
                    onBlur={() => setHoveredClusterId(null)}
                    onClick={() => selectCluster(cluster)}
                  >
                    {primary.coverUrl ? (
                      <Image
                        src={primary.coverUrl}
                        alt=""
                        fill
                        sizes="44px"
                        unoptimized
                      />
                    ) : (
                      <span className="chapters-map-pin-placeholder" />
                    )}
                    {cluster.chapters.length > 1 && (
                      <span className="chapters-map-pin-count">
                        +{cluster.chapters.length - 1}
                      </span>
                    )}
                    <span className="chapters-map-pin-stem" />
                    <span className="chapters-map-pin-tooltip">
                      <strong>{primary.locationLabel}</strong>
                      <span>
                        {cluster.chapters.length === 1
                          ? primary.title
                          : `${cluster.chapters.length} chapters`}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            {mappedChapters.length === 0 && (
              <div className="chapters-map-empty">
                Add a city or country to your chapters to see them on the map.
              </div>
            )}

            <div className="chapters-map-zoom">
              <button type="button" aria-label="Zoom in" onClick={() => zoomAt(1.25)}>+</button>
              <button type="button" aria-label="Zoom out" onClick={() => zoomAt(0.8)}>-</button>
              <button
                type="button"
                onClick={() => {
                  applyTransform(INITIAL_TRANSFORM);
                  setActiveRegion("World");
                }}
              >
                Reset
              </button>
            </div>
          </div>

          {selectedCluster && selectedCluster.chapters.length > 1 && (
            <section className="chapters-map-picker" aria-label="Chapters at this location">
              <p>{selectedCluster.chapters[0].locationLabel}</p>
              <div>
                {selectedCluster.chapters.map((chapter) => (
                  <button
                    type="button"
                    key={chapter.id}
                    style={{ borderLeftColor: chapterColors.get(chapter.id) }}
                    onClick={() => openChapter(chapter)}
                  >
                    <span className="chapters-map-picker-cover">
                      {chapter.coverUrl && (
                        <Image
                          src={chapter.coverUrl}
                          alt=""
                          fill
                          sizes="52px"
                          unoptimized
                        />
                      )}
                    </span>
                    <span>
                      <strong>{chapter.title}</strong>
                      <small>{chapter.locationLabel}</small>
                      <small>{formatDateRange(chapter.startDate, chapter.endDate)}</small>
                    </span>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </section>
    </div>,
    document.body,
  );
}

function clusterPoints(
  points: Array<{ chapter: MappedChapter; x: number; y: number }>,
  transform: ViewTransform,
  radius: number,
) {
  const clusters: PinCluster[] = [];
  for (const point of points) {
    const x = point.x * transform.k + transform.x;
    const y = point.y * transform.k + transform.y;
    const match = clusters.find(
      (cluster) => Math.hypot(cluster.x - x, cluster.y - y) <= radius,
    );
    if (match) {
      match.chapters.push(point.chapter);
      const count = match.chapters.length;
      match.x = (match.x * (count - 1) + x) / count;
      match.y = (match.y * (count - 1) + y) / count;
    } else {
      clusters.push({
        id: point.chapter.id,
        x,
        y,
        chapters: [point.chapter],
      });
    }
  }
  return clusters.map((cluster) => ({
    ...cluster,
    chapters: [...cluster.chapters].sort(compareMapChapters),
    id: cluster.chapters.map(({ id }) => id).sort().join(":"),
  }));
}

function toViewportPoint(
  event: ReactPointerEvent<SVGSVGElement>,
  element: SVGSVGElement,
) {
  const bounds = element.getBoundingClientRect();
  return {
    x: event.clientX - bounds.left,
    y: event.clientY - bounds.top,
  };
}

function pointerDistance(left: PointerPosition, right: PointerPosition) {
  return Math.hypot(right.x - left.x, right.y - left.y);
}

function pointerMidpoint(left: PointerPosition, right: PointerPosition) {
  return {
    x: (left.x + right.x) / 2,
    y: (left.y + right.y) / 2,
  };
}

function compareMapChapters(left: MappedChapter, right: MappedChapter) {
  return (
    (left.startDate ?? "").localeCompare(right.startDate ?? "") ||
    (right.endDate ?? right.startDate ?? "").localeCompare(
      left.endDate ?? left.startDate ?? "",
    ) ||
    left.id.localeCompare(right.id)
  );
}

function clamp(value: number, minimum: number, maximum: number) {
  return Math.min(maximum, Math.max(minimum, value));
}

function subscribeToClient() {
  return () => {};
}

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}
