"use client";

import { useEffect } from "react";
import Link from "next/link";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import type { PlanDay, PlanStop, PublicItinerary } from "@/lib/plan-types";

export default function ChapterItineraryModal({
  isOpen,
  itinerary,
  onClose,
  onViewDayPhotos,
  ownerPlanHref,
  isItineraryPrivate = false,
}: {
  isOpen: boolean;
  itinerary: PublicItinerary;
  onClose: () => void;
  onViewDayPhotos: (subchapterId: string) => void;
  ownerPlanHref?: string;
  isItineraryPrivate?: boolean;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const days = itinerary.days.map((day, index) => ({
    id: day.id,
    plan_id: "",
    day_number: day.day_number,
    plan_date: day.plan_date,
    title: day.title,
    summary: day.summary,
    night_area: day.night_area,
    stay_name: day.stay_name,
    stay_map_url: day.stay_map_url,
    stay_latitude: day.stay_latitude ?? null,
    stay_longitude: day.stay_longitude ?? null,
    transports: day.transports,
    linked_subchapter_id: day.linked_subchapter_id,
    sort_order: index,
    created_at: "",
    updated_at: "",
    linked_subchapter: null,
  } satisfies PlanDay));
  const stops = itinerary.days.flatMap((day) =>
    day.stops.map((stop) => ({
      ...stop,
      day_id: day.id,
      plan_id: "",
      created_at: "",
      updated_at: "",
    } satisfies PlanStop)),
  );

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
          </div>
          <div className="chapter-itinerary-owner-actions">
            {isItineraryPrivate && (
              <span className="chapter-itinerary-private">
                Private: only visible to you
              </span>
            )}
            {ownerPlanHref && <Link href={ownerPlanHref}>Open Plan</Link>}
            <button type="button" onClick={onClose}>Close</button>
          </div>
        </header>
        <TripPlanOptionCView
          plan={{
            id: "",
            title: itinerary.title,
            country: itinerary.country,
            start_date: itinerary.start_date,
            end_date: itinerary.end_date,
            linked_chapter: null,
          }}
          days={days}
          stops={stops}
          hero={false}
          onViewDayPhotos={onViewDayPhotos}
        />
      </section>
    </div>
  );
}
