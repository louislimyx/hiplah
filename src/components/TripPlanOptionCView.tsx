"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { formatDateRange } from "@/lib/dates";
import type { Plan, PlanDay, PlanStop } from "@/lib/plan-types";
import type { PlanMapPin } from "@/components/PlanVectorMap";
import {
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  buildOverviewStayPoints,
  resolveDayStayCoords,
  resolveStopCoords,
} from "@/lib/planMaps";

const PlanVectorMap = dynamic(() => import("@/components/PlanVectorMap"), {
  ssr: false,
  loading: () => (
    <div className="plan-map-skeleton" role="status">
      Loading map...
    </div>
  ),
});

export type TripPlanOptionCViewProps = {
  plan: Pick<
    Plan,
    | "id"
    | "title"
    | "country"
    | "start_date"
    | "end_date"
    | "linked_chapter"
  >;
  days: PlanDay[];
  stops: PlanStop[];
  hero?: boolean;
  editHref?: string;
  chapterHref?: string;
  onViewDayPhotos?: (subchapterId: string) => void;
  backLink?: { href: string; label: string };
  heroActions?: React.ReactNode;
  overviewMapHeaderAction?: React.ReactNode;
  overviewMapHeaderNotice?: React.ReactNode;
  dayMapHeaderAction?: React.ReactNode;
  dayMapHeaderNotice?: React.ReactNode;
  onActiveDayChange?: (dayId: string) => void;
  defaultOverviewCollapsed?: boolean;
  initialDayId?: string;
};

export default function TripPlanOptionCView({
  plan,
  days,
  stops,
  hero = true,
  editHref,
  chapterHref,
  onViewDayPhotos,
  backLink,
  heroActions,
  overviewMapHeaderAction,
  overviewMapHeaderNotice,
  dayMapHeaderAction,
  dayMapHeaderNotice,
  onActiveDayChange,
  defaultOverviewCollapsed = false,
  initialDayId,
}: TripPlanOptionCViewProps) {
  const [activeDayId, setActiveDayId] = useState(() => {
    if (initialDayId && days.some((day) => day.id === initialDayId)) {
      return initialDayId;
    }
    return days[0]?.id ?? "";
  });
  const [isOverviewCollapsed, setIsOverviewCollapsed] = useState(
    defaultOverviewCollapsed,
  );
  const [isDayMapCollapsed, setIsDayMapCollapsed] = useState(false);
  const [focusedPin, setFocusedPin] = useState<{
    id: string;
    seq: number;
  } | null>(null);
  const dayMapRef = useRef<HTMLDivElement | null>(null);

  const activeDay =
    days.find((day) => day.id === activeDayId) ?? days[0] ?? null;
  const activeStops = useMemo(
    () =>
      stops
        .filter((stop) => stop.day_id === activeDay?.id)
        .sort((left, right) => left.sort_order - right.sort_order),
    [stops, activeDay?.id],
  );
  const stayCount = days.filter((day) => day.stay_name).length;
  const overviewSummary = [
    `${days.length} ${days.length === 1 ? "day" : "days"}`,
    `${stops.length} ${stops.length === 1 ? "stop" : "stops"}`,
    ...(stayCount > 0
      ? [`${stayCount} ${stayCount === 1 ? "stay" : "stays"}`]
      : []),
  ].join(" · ");

  // Overview overnight stays & geodesic route
  const overviewStays = useMemo(
    () => buildOverviewStayPoints(days, stops),
    [days, stops],
  );

  const overviewPins = useMemo<PlanMapPin[]>(
    () =>
      overviewStays.stays.map((stay) => ({
        id: stay.id,
        lat: stay.lat,
        lng: stay.lng,
        badge: stay.nightBadge,
        title: stay.stayName,
        subtitle: stay.nightArea && stay.nightArea !== stay.stayName ? stay.nightArea : null,
        meta: stay.nightBadge,
        mapsUrl: stay.mapsUrl,
        kind: "stay",
      })),
    [overviewStays.stays],
  );

  // Active day stops + overnight stay anchor
  const dayPins = useMemo<PlanMapPin[]>(() => {
    if (!activeDay) return [];
    const pins: PlanMapPin[] = [];

    activeStops.forEach((stop, index) => {
      const coords = resolveStopCoords(stop);
      if (!coords) return;
      pins.push({
        id: stop.id,
        lat: coords.lat,
        lng: coords.lng,
        badge: String(index + 1),
        title: stop.title,
        subtitle: stop.address,
        meta: stop.start_time ? `${stop.start_time} · Stop ${index + 1}` : `Stop ${index + 1}`,
        mapsUrl: buildGoogleMapsPlaceUrl({
          name: stop.title,
          address: stop.address,
          lat: coords.lat,
          lng: coords.lng,
          existingUrl: stop.map_url,
        }),
        kind: "stop",
      });
    });

    const stayCoords = resolveDayStayCoords(activeDay);
    if (stayCoords) {
      const stayTitle = activeDay.stay_name || activeDay.night_area || "Overnight Stay";
      pins.push({
        id: `day-stay-${activeDay.id}`,
        lat: stayCoords.lat,
        lng: stayCoords.lng,
        badge: "Stay",
        title: stayTitle,
        subtitle: activeDay.night_area && activeDay.night_area !== stayTitle ? activeDay.night_area : null,
        meta: `Night ${activeDay.day_number} Stay`,
        mapsUrl: buildGoogleMapsPlaceUrl({
          name: stayTitle,
          address: activeDay.night_area,
          lat: stayCoords.lat,
          lng: stayCoords.lng,
          existingUrl: activeDay.stay_map_url,
        }),
        kind: "stay",
      });
    }

    return pins;
  }, [activeDay, activeStops]);

  const dayDirectionsUrl = useMemo(() => {
    if (!activeDay) return null;
    const inputs = activeStops.map((stop) => {
      const coords = resolveStopCoords(stop);
      return {
        name: stop.title,
        address: stop.address,
        lat: coords?.lat ?? null,
        lng: coords?.lng ?? null,
        existingUrl: stop.map_url,
      };
    });
    const stayCoords = resolveDayStayCoords(activeDay);
    if (inputs.length < 2 && stayCoords) {
      inputs.push({
        name: activeDay.stay_name || activeDay.night_area || "Overnight Stay",
        address: activeDay.night_area,
        lat: stayCoords.lat,
        lng: stayCoords.lng,
        existingUrl: activeDay.stay_map_url,
      });
    }
    return buildGoogleMapsDirectionsUrl(inputs, "driving");
  }, [activeDay, activeStops]);

  const activeDayStayUrl = activeDay
    ? buildGoogleMapsPlaceUrl({
        name: activeDay.stay_name,
        address: activeDay.night_area,
        lat: activeDay.stay_latitude,
        lng: activeDay.stay_longitude,
        existingUrl: activeDay.stay_map_url,
      })
    : null;

  function handleSelectDay(dayId: string) {
    setActiveDayId(dayId);
    setFocusedPin(null);
    onActiveDayChange?.(dayId);
  }

  function handleFocusStopOnMap(stopId: string) {
    if (isDayMapCollapsed) {
      setIsDayMapCollapsed(false);
    }
    setFocusedPin((prev) => ({
      id: stopId,
      seq: (prev?.seq ?? 0) + 1,
    }));
    dayMapRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  return (
    <div className="plan-option-c">
      {hero && (
        <section className="plan-option-c-hero">
          <div>
            {backLink && <Link href={backLink.href}>{backLink.label}</Link>}
            <p className="plan-kicker">HIPLAH PLAN</p>
            <h1>{plan.title}</h1>
            <p className="plan-option-c-meta">
              {[plan.country, formatDateRange(plan.start_date, plan.end_date, "Dates not set")]
                .filter(Boolean)
                .join(" · ")}
              {" · "}
              {days.length} {days.length === 1 ? "day" : "days"}
            </p>
          </div>
          <div className="plan-option-c-hero-actions">
            {editHref && <Link href={editHref}>Edit Plan</Link>}
            {chapterHref && (
              <Link href={chapterHref}>Open Chapter</Link>
            )}
            {heroActions}
          </div>
        </section>
      )}

      <section className="plan-option-c-overview" aria-labelledby="trip-overview-title">
        <button
          type="button"
          className="plan-option-c-section-heading plan-option-c-overview-toggle"
          aria-expanded={!isOverviewCollapsed}
          aria-controls="plan-overview-panel"
          onClick={() => setIsOverviewCollapsed((current) => !current)}
        >
          <span className="plan-option-c-overview-heading-copy">
            <span className="plan-kicker">LOGISTICS</span>
            <strong id="trip-overview-title">Trip Overview</strong>
            <small>{overviewSummary}</small>
          </span>
          <span className="plan-option-c-overview-toggle-action">
            {isOverviewCollapsed ? "Expand" : "Collapse"}
            <svg
              className={isOverviewCollapsed ? "" : "is-expanded"}
              viewBox="0 0 16 16"
              aria-hidden="true"
            >
              <path d="m4 6 4 4 4-4" />
            </svg>
          </span>
        </button>
        {!isOverviewCollapsed && (
          <div
            id="plan-overview-panel"
            className="plan-option-c-overview-panel"
          >
            <div className="plan-logistics-table" role="table" aria-label="Trip overview">
              <div className="plan-logistics-table-head" role="row">
                {["Day", "Date", "Area", "Hotel / Stay", "Transport", "Stops"].map(
                  (heading) => <span role="columnheader" key={heading}>{heading}</span>,
                )}
              </div>
              {days.map((day) => {
                const dayStops = stops.filter((stop) => stop.day_id === day.id);
                const stayUrl = buildGoogleMapsPlaceUrl({
                  name: day.stay_name,
                  address: day.night_area,
                  lat: day.stay_latitude,
                  lng: day.stay_longitude,
                  existingUrl: day.stay_map_url,
                });
                return (
                  <button
                    type="button"
                    role="row"
                    className={`plan-logistics-row ${activeDay?.id === day.id ? "is-active" : ""}`}
                    key={day.id}
                    onClick={() => handleSelectDay(day.id)}
                  >
                    <span role="cell"><strong>Day {day.day_number}</strong><small>{day.title}</small></span>
                    <span role="cell">{formatDayDate(day.plan_date)}</span>
                    <span role="cell">{day.night_area || "-"}</span>
                    <span role="cell">
                      {day.stay_name ? (
                        stayUrl ? (
                          <a
                            href={stayUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(event) => event.stopPropagation()}
                          >
                            {day.stay_name} ↗
                          </a>
                        ) : day.stay_name
                      ) : "-"}
                    </span>
                    <span role="cell" className="plan-logistics-transports">
                      {day.transports.length > 0
                        ? day.transports.map((transport) => (
                            <i key={transport}>{transport}</i>
                          ))
                        : <span>-</span>}
                    </span>
                    <span role="cell">{dayStops.length}</span>
                  </button>
                );
              })}
            </div>

            <div className="plan-overview-map-wrap">
              <PlanVectorMap
                mode="overview"
                pins={overviewPins}
                routeSegments={overviewStays.routeSegments}
                heading="Overnight Stays Map"
                summary={
                  overviewPins.length > 0
                    ? `${overviewPins.length} pinned ${overviewPins.length === 1 ? "stay" : "stays"}`
                    : undefined
                }
                directionsUrl={overviewStays.directionsUrl}
                directionsLabel="Open Stay Route"
                headerAction={overviewMapHeaderAction}
                headerNotice={overviewMapHeaderNotice}
                emptyMessage="Add coordinates or paste a Google Maps link on overnight stays to see the trip route."
                ariaLabel="Trip overnight stays map"
              />
            </div>

            {days.length >= 6 && (
              <div className="plan-option-c-overview-bottom-action">
                <button
                  type="button"
                  onClick={() => setIsOverviewCollapsed(true)}
                >
                  Collapse overview
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {activeDay && (
        <section className="plan-option-c-day" aria-labelledby="active-plan-day-title">
          <nav className="plan-option-c-switcher" aria-label="Choose plan day">
            {days.map((day) => (
              <button
                type="button"
                className={day.id === activeDay.id ? "is-active" : ""}
                key={day.id}
                onClick={() => handleSelectDay(day.id)}
              >
                Day {day.day_number}
              </button>
            ))}
          </nav>
          <article className="plan-day-sheet">
            <header>
              <div>
                <p className="plan-kicker">DAY {activeDay.day_number} · {formatDayDate(activeDay.plan_date)}</p>
                <h2 id="active-plan-day-title">{activeDay.title || `Day ${activeDay.day_number}`}</h2>
                {activeDay.summary && <p>{activeDay.summary}</p>}
              </div>
              {activeDay.linked_subchapter_id && onViewDayPhotos ? (
                <button
                  type="button"
                  onClick={() => onViewDayPhotos(activeDay.linked_subchapter_id!)}
                >
                  {(activeDay.linked_subchapter?.photo_count ?? 0) > 0
                    ? "View Day Photos"
                    : "Open Subchapter"}
                </button>
              ) : activeDay.linked_subchapter ? (
                <Link href={`/dashboard/chapters/${activeDay.linked_subchapter.id}`}>
                  {activeDay.linked_subchapter.photo_count > 0
                    ? "View Day Photos"
                    : "Open Subchapter"}
                </Link>
              ) : null}
            </header>
            <div className="plan-day-logistics-strip">
              <div><span>Area</span><strong>{activeDay.night_area || "-"}</strong></div>
              <div>
                <span>Hotel / Stay</span>
                <strong>
                  {activeDay.stay_name && activeDayStayUrl ? (
                    <a href={activeDayStayUrl} target="_blank" rel="noopener noreferrer">
                      {activeDay.stay_name} ↗
                    </a>
                  ) : activeDay.stay_name || "-"}
                </strong>
              </div>
              <div className="plan-day-logistics-transport">
                <span>Transport</span>
                <strong>
                  {activeDay.transports.map((transport) => <i key={transport}>{transport}</i>)}
                  {activeDay.transports.length === 0 && "-"}
                </strong>
              </div>
            </div>

            <div className="plan-schedule" role="table" aria-label={`Day ${activeDay.day_number} schedule`}>
              <div className="plan-schedule-head" role="row">
                <span role="columnheader">Time</span>
                <span role="columnheader">Stop</span>
                <span role="columnheader">Travel</span>
              </div>
              {activeStops.length > 0 ? activeStops.map((stop, index) => {
                const coords = resolveStopCoords(stop);
                const placeUrl = buildGoogleMapsPlaceUrl({
                  name: stop.title,
                  address: stop.address,
                  lat: coords?.lat ?? null,
                  lng: coords?.lng ?? null,
                  existingUrl: stop.map_url,
                });
                return (
                  <div className="plan-schedule-row" role="row" key={stop.id}>
                    <span role="cell">{stop.start_time || "-"}</span>
                    <div role="cell" className="plan-schedule-stop">
                      <div className="plan-schedule-stop-head">
                        <span className="plan-schedule-stop-index" aria-hidden="true">
                          {index + 1}
                        </span>
                        <h3>{stop.title}</h3>
                        {coords && (
                          <button
                            type="button"
                            className="plan-schedule-pin-btn"
                            title={`Focus Stop ${index + 1} on Day Map`}
                            aria-label={`Focus ${stop.title} on Day Map`}
                            onClick={() => handleFocusStopOnMap(stop.id)}
                          >
                            <svg viewBox="0 0 16 16" aria-hidden="true">
                              <path d="M8 1.5a4.5 4.5 0 0 0-4.5 4.5c0 3.1 4.5 8.5 4.5 8.5s4.5-5.4 4.5-8.5A4.5 4.5 0 0 0 8 1.5Zm0 6a1.5 1.5 0 1 1 0-3 1.5 1.5 0 0 1 0 3Z" />
                            </svg>
                            Pin
                          </button>
                        )}
                      </div>
                      {(stop.address || placeUrl) && (
                        <p>
                          {stop.address || (coords ? "Pinned location" : null)}
                          {placeUrl && (
                            <a
                              href={placeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              Maps ↗
                            </a>
                          )}
                        </p>
                      )}
                      {stop.notes && <p>{stop.notes}</p>}
                      {stop.added_by && <small>Added by {stop.added_by}</small>}
                      {stop.backup_option && (
                        <div className="plan-rainy-backup">
                          <strong>Rainy-day backup</strong>
                          <span>{stop.backup_option}</span>
                        </div>
                      )}
                    </div>
                    <span role="cell">{stop.drive_duration || "-"}</span>
                  </div>
                );
              }) : (
                <p className="plan-schedule-empty">No stops yet.</p>
              )}
            </div>

            <div className="plan-day-map-section" ref={dayMapRef}>
              <button
                type="button"
                className="plan-day-map-toggle"
                aria-expanded={!isDayMapCollapsed}
                aria-controls={`plan-day-map-panel-${activeDay.id}`}
                onClick={() => setIsDayMapCollapsed((current) => !current)}
              >
                <span>
                  Day {activeDay.day_number} Map
                  {dayPins.length > 0
                    ? ` · ${dayPins.length} ${dayPins.length === 1 ? "pin" : "pins"}`
                    : ""}
                </span>
                <span className="plan-day-map-toggle-action">
                  {isDayMapCollapsed ? "Show map" : "Hide map"}
                  <svg
                    className={isDayMapCollapsed ? "" : "is-expanded"}
                    viewBox="0 0 16 16"
                    aria-hidden="true"
                  >
                    <path d="m4 6 4 4 4-4" />
                  </svg>
                </span>
              </button>
              {!isDayMapCollapsed && (
                <div
                  id={`plan-day-map-panel-${activeDay.id}`}
                  className="plan-day-map-panel"
                >
                  <PlanVectorMap
                    mode="day"
                    pins={dayPins}
                    heading={`Day ${activeDay.day_number} Route`}
                    summary={
                      activeStops.length > 0
                        ? `${activeStops.length} ${activeStops.length === 1 ? "stop" : "stops"}`
                        : undefined
                    }
                    directionsUrl={dayDirectionsUrl}
                    directionsLabel="Navigate Day in Google Maps"
                    headerAction={dayMapHeaderAction}
                    headerNotice={dayMapHeaderNotice}
                    focusedPinId={focusedPin?.id ?? null}
                    focusSeq={focusedPin?.seq ?? 0}
                    emptyMessage="Add coordinates or paste a Google Maps link on stops to plot this day on the map."
                    ariaLabel={`Day ${activeDay.day_number} interactive route map`}
                  />
                </div>
              )}
            </div>
          </article>
        </section>
      )}
    </div>
  );
}

function formatDayDate(value: string | null) {
  if (!value) return "-";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}
