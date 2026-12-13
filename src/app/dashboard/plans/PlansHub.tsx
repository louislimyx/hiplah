"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import CountrySelect from "@/components/CountrySelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import ChapterSelect from "@/components/ChapterSelect";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import { formatDateRange, getLocalTodayDateString } from "@/lib/dates";
import type { Plan, PlanChapterSummary } from "@/lib/plan-types";

export default function PlansHub({
  initialPlans,
  unlinkedChapters,
  favoriteCountries,
  displayName,
  username,
  avatarUrl,
  email,
}: {
  initialPlans: Plan[];
  unlinkedChapters: PlanChapterSummary[];
  favoriteCountries: string[];
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
}) {
  const router = useRouter();
  const today = getLocalTodayDateString();
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [country, setCountry] = useState("");
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(today);
  const [createChapter, setCreateChapter] = useState(false);
  const [chapterId, setChapterId] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState("");

  async function createPlan() {
    if (creating) return;
    if (!title.trim()) {
      setError("A trip title is required.");
      return;
    }
    setCreating(true);
    setError("");
    try {
      const response = await fetch("/api/plans", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          country,
          start_date: startDate,
          end_date: endDate,
          createLinkedChapter: createChapter,
          chapterId: !createChapter && chapterId ? chapterId : undefined,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        plan?: { id: string };
      };
      if (!response.ok || !payload.plan) {
        throw new Error(payload.error ?? "Unable to create plan.");
      }
      router.push(`/dashboard/plans/${payload.plan.id}`);
    } catch (createError) {
      setError(
        createError instanceof Error ? createError.message : "Unable to create plan.",
      );
      setCreating(false);
    }
  }

  return (
    <main className="plan-shell">
      <PlanDashboardHeader
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        email={email}
      />

      <section className="plan-hub-heading">
        <div>
          <p className="plan-kicker">HIPLAH PLAN</p>
          <h1>Trip Plans</h1>
          <p>Plan the days first. Add the photo chapter whenever you are ready.</p>
        </div>
        <button
          className="plan-primary-button"
          type="button"
          onClick={() => setCreateOpen(true)}
        >
          <span aria-hidden="true">+</span> New Plan
        </button>
      </section>

      {initialPlans.length ? (
        <section className="plan-card-grid" aria-label="Trip plans">
          {initialPlans.map((plan) => (
            <Link
              className="plan-card"
              href={`/dashboard/plans/${plan.id}`}
              key={plan.id}
            >
              <div className="plan-card-topline">
                <span>{plan.country || "Anywhere"}</span>
                <span>{plan.day_count ?? 0} {(plan.day_count ?? 0) === 1 ? "day" : "days"}</span>
              </div>
              <h2>{plan.title}</h2>
              <p className="plan-card-date">
                {formatDateRange(plan.start_date, plan.end_date, "Dates not set")}
              </p>
              <span className={plan.linked_chapter ? "plan-status-linked" : "plan-status"}>
                {plan.linked_chapter
                  ? `Linked to ${plan.linked_chapter.title}`
                  : "Standalone plan"}
              </span>
            </Link>
          ))}
        </section>
      ) : (
        <section className="plan-empty-state">
          <p className="plan-kicker">Your next trip starts here</p>
          <h2>Make a plan first.</h2>
          <p>You can create a trip on its own and link a Photo Chapter at any time.</p>
          <button
            className="plan-primary-button"
            type="button"
            onClick={() => setCreateOpen(true)}
          >
            Create your first plan
          </button>
        </section>
      )}

      {createOpen && (
        <div className="plan-modal-backdrop" role="presentation">
          <section
            className="plan-modal plan-create-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-plan-title"
          >
            <div className="plan-modal-header">
              <div>
                <p className="plan-kicker">NEW TRIP</p>
                <h2 id="create-plan-title">Create a plan</h2>
              </div>
              <button
                className="plan-icon-button"
                type="button"
                aria-label="Close create plan"
                onClick={() => setCreateOpen(false)}
              >
                Close
              </button>
            </div>
            <label className="plan-field plan-select-field">
              <span>Trip title</span>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="A long weekend in Kyoto"
                autoFocus
              />
            </label>
            <div className="plan-create-selects">
              <CountrySelect
                value={country}
                onChange={setCountry}
                initialFavoriteCountries={favoriteCountries}
              />
              <DateRangeSelect
                startDate={startDate}
                endDate={endDate}
                onChange={(start, end) => {
                  setStartDate(start);
                  setEndDate(end);
                }}
              />
            </div>
            <label className="plan-toggle-row">
              <input
                type="checkbox"
                checked={createChapter}
                onChange={(event) => {
                  setCreateChapter(event.target.checked);
                  if (event.target.checked) setChapterId("");
                }}
              />
              <span>
                <strong>Also create a photo chapter</strong>
                <small>Creates a linked chapter with the same title, country, and dates.</small>
              </span>
            </label>
            {!createChapter && (
              <div className="plan-chapter-select-wrap">
                <ChapterSelect
                  value={chapterId}
                  onChange={setChapterId}
                  chapters={unlinkedChapters}
                  label="Or link an existing chapter"
                  allowNone
                />
              </div>
            )}
            {error && <p className="plan-error" role="alert">{error}</p>}
            <div className="plan-modal-actions">
              <button type="button" onClick={() => setCreateOpen(false)}>Cancel</button>
              <button
                className="plan-primary-button"
                type="button"
                disabled={creating}
                onClick={() => void createPlan()}
              >
                {creating ? "Creating..." : "Create Plan"}
              </button>
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
