"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDateRange } from "@/lib/dates";
import type { Plan, PlanDay, PlanStop } from "@/lib/plan-types";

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
  const activeDay =
    days.find((day) => day.id === activeDayId) ?? days[0] ?? null;
  const activeStops = stops
    .filter((stop) => stop.day_id === activeDay?.id)
    .sort((left, right) => left.sort_order - right.sort_order);
  const stayCount = days.filter((day) => day.stay_name).length;
  const overviewSummary = [
    `${days.length} ${days.length === 1 ? "day" : "days"}`,
    `${stops.length} ${stops.length === 1 ? "stop" : "stops"}`,
    ...(stayCount > 0
      ? [`${stayCount} ${stayCount === 1 ? "stay" : "stays"}`]
      : []),
  ].join(" · ");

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
        <div
          id="plan-overview-panel"
          className="plan-option-c-overview-panel"
          hidden={isOverviewCollapsed}
        >
          <div className="plan-logistics-table" role="table" aria-label="Trip overview">
            <div className="plan-logistics-table-head" role="row">
              {["Day", "Date", "Area", "Hotel / Stay", "Transport", "Stops"].map(
                (heading) => <span role="columnheader" key={heading}>{heading}</span>,
              )}
            </div>
            {days.map((day) => {
              const dayStops = stops.filter((stop) => stop.day_id === day.id);
              return (
                <button
                  type="button"
                  role="row"
                  className={`plan-logistics-row ${activeDay?.id === day.id ? "is-active" : ""}`}
                  key={day.id}
                  onClick={() => setActiveDayId(day.id)}
                >
                  <span role="cell"><strong>Day {day.day_number}</strong><small>{day.title}</small></span>
                  <span role="cell">{formatDayDate(day.plan_date)}</span>
                  <span role="cell">{day.night_area || "-"}</span>
                  <span role="cell">
                    {day.stay_name ? (
                      day.stay_map_url ? (
                        <a
                          href={day.stay_map_url}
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
      </section>

      {activeDay && (
        <section className="plan-option-c-day" aria-labelledby="active-plan-day-title">
          <nav className="plan-option-c-switcher" aria-label="Choose plan day">
            {days.map((day) => (
              <button
                type="button"
                className={day.id === activeDay.id ? "is-active" : ""}
                key={day.id}
                onClick={() => setActiveDayId(day.id)}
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
                  {activeDay.stay_name && activeDay.stay_map_url ? (
                    <a href={activeDay.stay_map_url} target="_blank" rel="noopener noreferrer">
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
              {activeStops.length > 0 ? activeStops.map((stop) => (
                <div className="plan-schedule-row" role="row" key={stop.id}>
                  <span role="cell">{stop.start_time || "-"}</span>
                  <div role="cell" className="plan-schedule-stop">
                    <h3>{stop.title}</h3>
                    {stop.address && (
                      <p>
                        {stop.address}
                        <a
                          href={stop.map_url || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(stop.address)}`}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          Maps
                        </a>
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
              )) : (
                <p className="plan-schedule-empty">No stops yet.</p>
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
