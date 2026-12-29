"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import CountryMultiSelect from "@/components/CountryMultiSelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import { serializeCountriesLegacy } from "@/lib/countries";
import {
  getLocalTodayDateString,
  normalizeCreationDateRange,
} from "@/lib/dates";
import { SUPPORTED_CURRENCIES } from "@/lib/financeMath";
import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";

type CreateMode = "choose" | "trip" | "split";

export default function UnifiedCreateModal({
  onClose,
  onOpenChapterModal,
  favoriteCountries,
  displayName,
  preferredCurrency = "SGD",
  chapterLimitReached = false,
}: {
  onClose: () => void;
  onOpenChapterModal: () => void;
  favoriteCountries: string[];
  displayName: string | null;
  preferredCurrency?: string;
  chapterLimitReached?: boolean;
}) {
  const router = useRouter();
  const today = getLocalTodayDateString();

  const [mode, setMode] = useState<CreateMode>("choose");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  // New Trip form state
  const [tripTitle, setTripTitle] = useState("");
  const [tripCountries, setTripCountries] = useState<string[]>([]);
  const [tripStartDate, setTripStartDate] = useState(today);
  const [tripEndDate, setTripEndDate] = useState(today);
  const [includePlan, setIncludePlan] = useState(true);
  const [includeVault, setIncludeVault] = useState(true);
  const [includeFinance, setIncludeFinance] = useState(true);

  // Quick Expense Split form state
  const [splitTitle, setSplitTitle] = useState("");
  const [splitCurrency, setSplitCurrency] = useState(
    preferredCurrency || "SGD",
  );
  const [splitMembersText, setSplitMembersText] = useState(
    displayName?.trim() || "Me",
  );

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !submitting) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose, submitting]);

  async function handleCreateTrip() {
    if (submitting) return;
    if (!tripTitle.trim()) {
      setError("A trip title is required.");
      return;
    }
    const dateRange = normalizeCreationDateRange(tripStartDate, tripEndDate);
    if (dateRange.error) {
      setError(dateRange.error);
      return;
    }

    setSubmitting(true);
    setError("");
    const safeTitle = tripTitle.trim();
    const legacyTripCountry = serializeCountriesLegacy(tripCountries);

    try {
      // 1. Create the Chapter with broad category "Trip"
      const chRes = await fetch("/api/dashboard/chapters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: safeTitle,
          countries: tripCountries,
          country: legacyTripCountry,
          category: "Trip",
          eventDate: dateRange.start,
          endDate: dateRange.end,
          visibility: "shareable",
          allowDownloads: true,
        }),
      });
      const chData = (await chRes.json().catch(() => ({}))) as {
        error?: string;
        chapter?: { id: string };
      };
      if (!chRes.ok || !chData.chapter?.id) {
        throw new Error(chData.error ?? "Unable to create trip chapter.");
      }
      const chapterId = chData.chapter.id;

      // 2. Optionally create linked Plan
      let planId: string | null = null;
      if (includePlan) {
        const planRes = await fetch("/api/plans", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: safeTitle,
            country: legacyTripCountry,
            startDate: dateRange.start,
            endDate: dateRange.end,
            chapterId,
          }),
        });
        const planData = (await planRes.json().catch(() => ({}))) as {
          plan?: { id: string };
        };
        if (planRes.ok && planData.plan?.id) {
          planId = planData.plan.id;
        }
      }

      // 3. Optionally create linked Finance tracker
      let trackerId: string | null = null;
      if (includeFinance) {
        const finRes = await fetch("/api/finance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: safeTitle,
            base_currency: preferredCurrency || "SGD",
            memberNames: [displayName?.trim() || "Me"],
            planId: planId ?? undefined,
            chapterId,
          }),
        });
        const finData = (await finRes.json().catch(() => ({}))) as {
          tracker?: { id: string };
        };
        if (finRes.ok && finData.tracker?.id) {
          trackerId = finData.tracker.id;
        }
      }

      // 4. Optionally create linked Vault
      if (includeVault) {
        await fetch("/api/vault", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: safeTitle,
            country: legacyTripCountry,
            start_date: dateRange.start,
            end_date: dateRange.end,
            plan_id: planId,
            finance_tracker_id: trackerId,
            chapter_id: chapterId,
          }),
        }).catch(() => null);
      }

      // Route to Plan if created & upcoming/active, otherwise Chapter editor
      const targetHref =
        planId && dateRange.start && dateRange.start >= today
          ? `/dashboard/plans/${planId}`
          : `/dashboard/chapters/${chapterId}?mode=edit`;

      router.push(targetHref);
      router.refresh();
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to create trip.");
      setSubmitting(false);
    }
  }

  async function handleCreateQuickSplit() {
    if (submitting) return;
    if (!splitTitle.trim()) {
      setError("A split title is required.");
      return;
    }
    const members = splitMembersText
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    if (members.length === 0) {
      setError("Enter at least one member name.");
      return;
    }

    setSubmitting(true);
    setError("");
    try {
      const res = await fetch("/api/finance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: splitTitle.trim(),
          base_currency: splitCurrency,
          memberNames: members,
        }),
      });
      const data = (await res.json().catch(() => ({}))) as {
        error?: string;
        tracker?: { id: string };
      };
      if (!res.ok || !data.tracker?.id) {
        throw new Error(data.error ?? "Unable to create expense tracker.");
      }
      router.push(`/dashboard/finance/${data.tracker.id}`);
      router.refresh();
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to create expense tracker.",
      );
      setSubmitting(false);
    }
  }

  return (
    <div
      className="plan-modal-backdrop plan-create-unified-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <section
        className="plan-modal plan-create-unified-modal unified-create-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="unified-create-title"
      >
        <div className="plan-create-modal-sticky-head">
          <div className="plan-modal-header">
            <div>
              <p className="plan-kicker">
                {mode === "choose"
                  ? "CREATE NEW"
                  : mode === "trip"
                    ? "NEW TRIP"
                    : "QUICK EXPENSE SPLIT"}
              </p>
              <h2 id="unified-create-title">
                {mode === "choose"
                  ? "What are you starting?"
                  : mode === "trip"
                    ? "Set up a trip workspace"
                    : "Start a quick expense split"}
              </h2>
            </div>
            <button
              className="plan-icon-button"
              type="button"
              aria-label="Close create dialog"
              disabled={submitting}
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>

        <div className="plan-create-modal-body">
          {mode === "choose" && (
            <div className="unified-create-options">
              <button
                type="button"
                className="unified-create-option-card"
                disabled={chapterLimitReached}
                onClick={() => {
                  setError("");
                  setMode("trip");
                }}
              >
                <div className="unified-create-option-head">
                  <strong>New Trip</strong>
                  <span className="unified-create-option-tag">All-in-one</span>
                </div>
                <p>
                  Start a Trip with Chapter plus optional Plan, Vault, and
                  Finance linked together in one workspace.
                </p>
              </button>

              <button
                type="button"
                className="unified-create-option-card"
                disabled={chapterLimitReached}
                onClick={() => {
                  onClose();
                  onOpenChapterModal();
                }}
              >
                <div className="unified-create-option-head">
                  <strong>New Chapter</strong>
                  <span className="unified-create-option-tag">Photos</span>
                </div>
                <p>
                  Fast photo chapter for Everyday, Food &amp; Cafe, Event, Day
                  Trip, or Trip moments.
                </p>
              </button>

              <button
                type="button"
                className="unified-create-option-card"
                onClick={() => {
                  setError("");
                  setMode("split");
                }}
              >
                <div className="unified-create-option-head">
                  <strong>Quick Expense Split</strong>
                  <span className="unified-create-option-tag">Finance</span>
                </div>
                <p>
                  Lightweight standalone expense tracker for casual group
                  dinners, outings, or shared bills.
                </p>
              </button>

              {chapterLimitReached && (
                <p className="unified-create-limit-note">
                  You have reached the chapter limit. You can still create a
                  Quick Expense Split.
                </p>
              )}
            </div>
          )}

          {mode === "trip" && (
            <div className="plan-create-manual-fields">
              <label className="plan-field">
                <span>Trip title</span>
                <input
                  type="text"
                  value={tripTitle}
                  maxLength={MAX_CHAPTER_TITLE_LENGTH}
                  onChange={(event) => {
                    setTripTitle(event.target.value);
                    setError("");
                  }}
                  placeholder="Kyoto autumn trip"
                  autoFocus
                />
              </label>

              <div className="chapter-create-meta-grid">
                <CountryMultiSelect
                  value={tripCountries}
                  onChange={setTripCountries}
                  initialFavoriteCountries={favoriteCountries}
                />
                <DateRangeSelect
                  startDate={tripStartDate}
                  endDate={tripEndDate}
                  onChange={(start, end) => {
                    setTripStartDate(start);
                    setTripEndDate(end);
                    setError("");
                  }}
                />
              </div>

              <div className="unified-trip-tools-box">
                <span className="plan-kicker">INCLUDED TOOLS</span>
                <p className="unified-trip-tools-hint">
                  Chapter is always included. Pick which planning tools to
                  enable now (you can add or link more anytime).
                </p>
                <div className="unified-trip-checkboxes">
                  <label className="unified-trip-check">
                    <input
                      type="checkbox"
                      checked={includePlan}
                      onChange={(e) => setIncludePlan(e.target.checked)}
                    />
                    <span>
                      <strong>Plan</strong>
                      <small>Day-by-day itinerary and stays</small>
                    </span>
                  </label>
                  <label className="unified-trip-check">
                    <input
                      type="checkbox"
                      checked={includeVault}
                      onChange={(e) => setIncludeVault(e.target.checked)}
                    />
                    <span>
                      <strong>Vault</strong>
                      <small>Bookings, tickets, and email drop box</small>
                    </span>
                  </label>
                  <label className="unified-trip-check">
                    <input
                      type="checkbox"
                      checked={includeFinance}
                      onChange={(e) => setIncludeFinance(e.target.checked)}
                    />
                    <span>
                      <strong>Finance</strong>
                      <small>Multi-currency trip expenses and splits</small>
                    </span>
                  </label>
                </div>
              </div>
            </div>
          )}

          {mode === "split" && (
            <div className="plan-create-manual-fields">
              <label className="plan-field">
                <span>Split title</span>
                <input
                  type="text"
                  value={splitTitle}
                  maxLength={MAX_CHAPTER_TITLE_LENGTH}
                  onChange={(event) => {
                    setSplitTitle(event.target.value);
                    setError("");
                  }}
                  placeholder="Saturday dim sum or weekend chalet"
                  autoFocus
                />
              </label>

              <div className="plan-create-selects">
                <label className="plan-field plan-visibility-select">
                  <span>Base currency</span>
                  <select
                    value={splitCurrency}
                    onChange={(event) => setSplitCurrency(event.target.value)}
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} - {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="plan-field">
                  <span>Members (comma-separated)</span>
                  <input
                    type="text"
                    value={splitMembersText}
                    onChange={(event) => {
                      setSplitMembersText(event.target.value);
                      setError("");
                    }}
                    placeholder="Alex, Jamie, Sam"
                  />
                </label>
              </div>
            </div>
          )}

          {error && (
            <p className="plan-error" role="alert">
              {error}
            </p>
          )}
        </div>

        <div className="plan-create-modal-sticky-foot">
          {mode === "choose" ? (
            <button type="button" onClick={onClose}>
              Cancel
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={submitting}
                onClick={() => {
                  setError("");
                  setMode("choose");
                }}
              >
                Back
              </button>
              {mode === "trip" ? (
                <button
                  className="plan-primary-button"
                  type="button"
                  disabled={submitting || !tripTitle.trim()}
                  onClick={() => void handleCreateTrip()}
                >
                  {submitting ? "Creating..." : "Create Trip"}
                </button>
              ) : (
                <button
                  className="plan-primary-button"
                  type="button"
                  disabled={submitting || !splitTitle.trim()}
                  onClick={() => void handleCreateQuickSplit()}
                >
                  {submitting ? "Creating..." : "Create Split"}
                </button>
              )}
            </>
          )}
        </div>
      </section>
    </div>
  );
}
