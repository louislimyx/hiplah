"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import CountryMultiSelect from "@/components/CountryMultiSelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import { normalizeCountries, serializeCountriesLegacy } from "@/lib/countries";
import { getLocalTodayDateString, normalizeCreationDateRange } from "@/lib/dates";
import {
  MAX_CHAPTER_SUBTITLE_LENGTH,
  MAX_CHAPTER_TITLE_LENGTH,
} from "@/lib/quotas";
import { CHAPTER_CATEGORIES } from "@/lib/taxonomy";
import type { ChapterVisibility } from "@/types/database";

export type StandalonePlanOption = {
  id: string;
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
};

export default function CreateChapterModal({
  onClose,
  username,
  favoriteCountries,
  standalonePlans,
}: {
  onClose: () => void;
  username: string | null;
  favoriteCountries: string[];
  standalonePlans: StandalonePlanOption[];
}) {
  const router = useRouter();
  const today = getLocalTodayDateString();
  const [title, setTitle] = useState("");
  const [subtitle, setSubtitle] = useState("");
  const [countries, setCountries] = useState<string[]>([]);
  const [category, setCategory] = useState("");
  const [eventDate, setEventDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [datesCustomized, setDatesCustomized] = useState(false);
  const [visibility, setVisibility] = useState<ChapterVisibility>("shareable");
  const [allowDownloads, setAllowDownloads] = useState(true);
  const [selectedPlanId, setSelectedPlanId] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !creating) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [creating, onClose]);

  function handlePlanSelection(planId: string) {
    setSelectedPlanId(planId);
    setError("");
    if (!planId) return;
    const plan = standalonePlans.find((item) => item.id === planId);
    if (!plan) return;
    if (!title.trim()) {
      setTitle(plan.title.slice(0, MAX_CHAPTER_TITLE_LENGTH));
    }
    if (countries.length === 0 && plan.country) {
      setCountries(normalizeCountries(plan.country));
    }
    if (!datesCustomized && plan.start_date) {
      setEventDate(plan.start_date);
      setEndDate(plan.end_date ?? plan.start_date);
    }
  }

  async function createChapter() {
    if (creating) return;
    if (!title.trim()) {
      setError("A chapter title is required.");
      return;
    }
    const dateRange = normalizeCreationDateRange(eventDate, endDate);
    if (dateRange.error) {
      setError(dateRange.error);
      return;
    }
    setCreating(true);
    setError("");
    try {
      const response = await fetch("/api/dashboard/chapters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title.trim(),
          subtitle: subtitle.trim(),
          countries,
          country: serializeCountriesLegacy(countries),
          category,
          eventDate: dateRange.start,
          endDate: dateRange.end,
          visibility,
          allowDownloads,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        chapter?: { id: string };
      };
      if (!response.ok || !payload.chapter) {
        throw new Error(payload.error ?? "Unable to create chapter.");
      }

      if (selectedPlanId) {
        await fetch(`/api/plans/${selectedPlanId}/link`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ chapterId: payload.chapter.id }),
        }).catch(() => null);
      }

      router.push(`/dashboard/chapters/${payload.chapter.id}?mode=edit`);
      router.refresh();
      onClose();
    } catch (createError) {
      setError(
        createError instanceof Error
          ? createError.message
          : "Unable to create chapter.",
      );
      setCreating(false);
    }
  }

  return (
    <div
      className="plan-modal-backdrop plan-create-unified-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !creating) onClose();
      }}
    >
      <section
        className="plan-modal plan-create-unified-modal chapter-create-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="create-chapter-title"
      >
        <div className="plan-create-modal-sticky-head">
          <div className="plan-modal-header">
            <div>
              <p className="plan-kicker">NEW CHAPTER</p>
              <h2 id="create-chapter-title">Create a chapter</h2>
            </div>
            <button
              className="plan-icon-button"
              type="button"
              aria-label="Close create chapter"
              disabled={creating}
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>

        <div className="plan-create-modal-body">
          <div className="plan-create-manual-fields">
            <label className="plan-field">
              <span>Chapter title</span>
              <input
                type="text"
                value={title}
                maxLength={MAX_CHAPTER_TITLE_LENGTH}
                onChange={(event) => {
                  setTitle(event.target.value);
                  setError("");
                }}
                placeholder="Kyoto autumn trip or weekend celebration"
                autoFocus
              />
              {MAX_CHAPTER_TITLE_LENGTH - title.length <= 15 && (
                <span className="chapter-length-counter" aria-live="polite">
                  {title.length} / {MAX_CHAPTER_TITLE_LENGTH}
                </span>
              )}
            </label>

            <label className="plan-field">
              <span>Subtitle (optional)</span>
              <input
                type="text"
                value={subtitle}
                maxLength={MAX_CHAPTER_SUBTITLE_LENGTH}
                onChange={(event) => setSubtitle(event.target.value)}
                placeholder="Set the scene..."
              />
              {MAX_CHAPTER_SUBTITLE_LENGTH - subtitle.length <= 15 && (
                <span className="chapter-length-counter" aria-live="polite">
                  {subtitle.length} / {MAX_CHAPTER_SUBTITLE_LENGTH}
                </span>
              )}
            </label>

            <div className="chapter-create-meta-grid">
              <CountryMultiSelect
                value={countries}
                onChange={setCountries}
                initialFavoriteCountries={favoriteCountries}
              />
              <label className="plan-field plan-visibility-select">
                <span>Category</span>
                <select
                  value={category}
                  className={!category ? "is-placeholder" : undefined}
                  onChange={(event) => setCategory(event.target.value)}
                >
                  <option value="">Not set</option>
                  {CHAPTER_CATEGORIES.map((item) => (
                    <option key={item} value={item}>
                      {item}
                    </option>
                  ))}
                </select>
              </label>
              <DateRangeSelect
                startDate={eventDate}
                endDate={endDate}
                onChange={(start, end) => {
                  setEventDate(start);
                  setEndDate(end);
                  setDatesCustomized(true);
                  setError("");
                }}
              />
            </div>

            <div className="plan-create-selects">
              <label className="plan-field plan-visibility-select">
                <span>Visibility</span>
                <select
                  value={visibility}
                  onChange={(event) =>
                    setVisibility(event.target.value as ChapterVisibility)
                  }
                >
                  <option value="private">Private</option>
                  <option value="shareable">Link-only</option>
                  <option value="profile">On Profile</option>
                </select>
              </label>
              <label className="plan-field plan-visibility-select">
                <span>Downloads</span>
                <select
                  value={String(allowDownloads)}
                  onChange={(event) =>
                    setAllowDownloads(event.target.value === "true")
                  }
                >
                  <option value="true">Everyone</option>
                  <option value="false">Only me</option>
                </select>
              </label>
            </div>

            {visibility === "profile" && !username && (
              <p className="chapter-profile-visibility-note">
                Set a username in{" "}
                <Link href="/dashboard/profile" onClick={onClose}>
                  Profile Settings
                </Link>{" "}
                so this chapter appears on your profile.
              </p>
            )}
          </div>

          {standalonePlans.length > 0 && (
            <section
              className="plan-create-chapter-section"
              aria-label="Connect a plan"
            >
              <p className="plan-kicker">HIPLAH PLAN (OPTIONAL)</p>
              <label className="plan-field plan-visibility-field">
                <span>Link an existing standalone plan</span>
                <select
                  value={selectedPlanId}
                  onChange={(event) => handlePlanSelection(event.target.value)}
                >
                  <option value="">Keep standalone for now</option>
                  {standalonePlans.map((plan) => (
                    <option key={plan.id} value={plan.id}>
                      {plan.title}
                    </option>
                  ))}
                </select>
                <small>
                  You can sync day subchapters from your plan once this chapter
                  opens.
                </small>
              </label>
            </section>
          )}

          {error && (
            <p className="plan-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="plan-create-modal-sticky-foot">
          <button type="button" disabled={creating} onClick={onClose}>
            Cancel
          </button>
          <button
            className="plan-primary-button"
            type="button"
            disabled={creating || !title.trim()}
            onClick={() => void createChapter()}
          >
            {creating ? "Creating..." : "Create Chapter"}
          </button>
        </div>
      </section>
    </div>
  );
}
