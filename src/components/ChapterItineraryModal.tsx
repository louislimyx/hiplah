"use client";

import { useEffect, useState } from "react";
import {
  TripDaySwitcher,
  TripStopTimeline,
} from "@/components/TripPlanWorkspace";
import { formatDateRange } from "@/lib/dates";
import type { PlanDay, PlanStop, PublicItinerary } from "@/lib/plan-types";

export default function ChapterItineraryModal({
  isOpen,
  itinerary,
  onClose,
  onViewDayPhotos,
}: {
  isOpen: boolean;
  itinerary: PublicItinerary;
  onClose: () => void;
  onViewDayPhotos: (subchapterId: string) => void;
}) {
  const [activeDayId, setActiveDayId] = useState(itinerary.days[0]?.id ?? "");
  const activeDay =
    itinerary.days.find((day) => day.id === activeDayId) ?? itinerary.days[0];

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen || !activeDay) return null;
  const days = itinerary.days.map((day, index) => ({
    id: day.id,
    plan_id: "",
    day_number: day.day_number,
    plan_date: day.plan_date,
    title: day.title,
    summary: day.summary,
    linked_subchapter_id: day.linked_subchapter_id,
    sort_order: index,
    created_at: "",
    updated_at: "",
    linked_subchapter: null,
  } satisfies PlanDay));
  const stops = activeDay.stops.map((stop) => ({
    ...stop,
    day_id: activeDay.id,
    plan_id: "",
    created_at: "",
    updated_at: "",
  } satisfies PlanStop));

  return (
    <div
      className="chapter-itinerary-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <section
        className="chapter-itinerary-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="chapter-itinerary-title"
      >
        <header>
          <div>
            <p className="plan-kicker">ITINERARY</p>
            <h2 id="chapter-itinerary-title">{itinerary.title}</h2>
            <span>
              {[itinerary.country, formatDateRange(itinerary.start_date, itinerary.end_date, "Dates not set")]
                .filter(Boolean)
                .join(" · ")}
            </span>
          </div>
          <button type="button" onClick={onClose}>Close</button>
        </header>
        <TripDaySwitcher
          days={days}
          activeDayId={activeDay.id}
          onSelect={setActiveDayId}
        />
        <section className="chapter-itinerary-day-copy">
          <p className="plan-kicker">DAY {activeDay.day_number}</p>
          <h3>{activeDay.title || `Day ${activeDay.day_number}`}</h3>
          {activeDay.plan_date && <span>{activeDay.plan_date}</span>}
          {activeDay.summary && <p>{activeDay.summary}</p>}
          {activeDay.linked_subchapter_id && (
            <button
              className="plan-primary-button"
              type="button"
              onClick={() => onViewDayPhotos(activeDay.linked_subchapter_id!)}
            >
              View Day Photos
            </button>
          )}
        </section>
        <TripStopTimeline
          stops={stops}
          readOnly
          onMove={() => undefined}
          onEdit={() => undefined}
          onDelete={() => undefined}
          onAdd={() => undefined}
        />
      </section>
    </div>
  );
}
