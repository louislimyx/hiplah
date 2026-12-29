"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import BrandMark from "@/components/BrandMark";
import BulkActionBar from "@/components/BulkActionBar";
import BulkDeleteConfirmModal from "@/components/BulkDeleteConfirmModal";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import { formatDateRange } from "@/lib/dates";
import { loadCreatePlanModal } from "@/lib/lazy-modals";
import { formatOwnerCollectionTitle } from "@/lib/profile";
import type { Plan, PlanChapterSummary } from "@/lib/plan-types";
import type { AccountQuotaUsage } from "@/lib/quotas";

const CreatePlanModal = dynamic(loadCreatePlanModal, { ssr: false });

export default function PlansHub({
  initialPlans,
  unlinkedChapters,
  favoriteCountries,
  displayName,
  username,
  avatarUrl,
  email,
  quota,
}: {
  initialPlans: Plan[];
  unlinkedChapters: PlanChapterSummary[];
  favoriteCountries: string[];
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  quota?: AccountQuotaUsage | null;
}) {
  const router = useRouter();
  const [createOpen, setCreateOpen] = useState(false);
  const [createMounted, setCreateMounted] = useState(false);
  const [failedCovers, setFailedCovers] = useState<Set<string>>(new Set());
  const [copiedPlanId, setCopiedPlanId] = useState<string | null>(null);
  const [deletedPlanIds, setDeletedPlanIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [linkFilter, setLinkFilter] = useState("");
  const [companionFilter, setCompanionFilter] = useState("");
  const [sortBy, setSortBy] = useState("start-newest");

  const activePlans = useMemo(
    () => initialPlans.filter((plan) => !deletedPlanIds.has(plan.id)),
    [deletedPlanIds, initialPlans],
  );
  const countries = useMemo(
    () =>
      Array.from(
        new Set(
          activePlans
            .map((plan) => plan.country?.trim())
            .filter((value): value is string => Boolean(value)),
        ),
      ).sort((a, b) => a.localeCompare(b)),
    [activePlans],
  );
  const filteredPlans = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    const list = activePlans.filter((plan) => {
      if (query) {
        const haystack = [
          plan.title,
          plan.country ?? "",
          plan.linked_chapter?.title ?? "",
        ]
          .join(" ")
          .toLocaleLowerCase();
        if (!haystack.includes(query)) return false;
      }
      if (countryFilter && plan.country !== countryFilter) return false;
      if (linkFilter === "linked" && !plan.linked_chapter) return false;
      if (linkFilter === "standalone" && plan.linked_chapter) return false;
      if (companionFilter === "enabled" && !plan.companion_enabled) return false;
      if (companionFilter === "private" && plan.companion_enabled) return false;
      return true;
    });
    return [...list].sort((a, b) => {
      if (sortBy === "created") {
        return b.created_at.localeCompare(a.created_at);
      }
      const dateA = a.start_date ?? "";
      const dateB = b.start_date ?? "";
      if (sortBy === "start-oldest") {
        if (!dateA && !dateB) return a.created_at.localeCompare(b.created_at);
        if (!dateA) return 1;
        if (!dateB) return -1;
        return dateA.localeCompare(dateB);
      }
      if (!dateA && !dateB) return b.created_at.localeCompare(a.created_at);
      if (!dateA) return 1;
      if (!dateB) return -1;
      return dateB.localeCompare(dateA);
    });
  }, [
    activePlans,
    companionFilter,
    countryFilter,
    linkFilter,
    searchQuery,
    sortBy,
  ]);
  const activeFilterCount =
    (searchQuery.trim() ? 1 : 0) +
    (countryFilter ? 1 : 0) +
    (linkFilter ? 1 : 0) +
    (companionFilter ? 1 : 0);
  const filtersActive = activeFilterCount > 0 || sortBy !== "start-newest";

  function resetFilters() {
    setSearchQuery("");
    setCountryFilter("");
    setLinkFilter("");
    setCompanionFilter("");
    setSortBy("start-newest");
  }
  const selectedPlans = activePlans.filter((plan) => selectedIds.has(plan.id));
  const selectedDayTotal = selectedPlans.reduce(
    (sum, plan) => sum + (plan.day_count ?? 0),
    0,
  );
  const plansTitle = formatOwnerCollectionTitle(displayName, "Plans");

  function openCreateModal() {
    setCreateMounted(true);
    setCreateOpen(true);
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setConfirmDeleteOpen(false);
    setBulkDeleteError("");
  }

  function togglePlanSelection(planId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(planId)) next.delete(planId);
      else next.add(planId);
      return next;
    });
  }

  async function confirmBulkDeletePlans() {
    if (bulkDeleting || selectedIds.size === 0) return;
    setBulkDeleting(true);
    setBulkDeleteError("");
    try {
      const response = await fetch("/api/plans/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ planIds: [...selectedIds] }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        deletedIds?: string[];
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to delete selected plans.");
      }
      const removed = payload.deletedIds ?? [...selectedIds];
      setDeletedPlanIds((current) => {
        const next = new Set(current);
        for (const id of removed) next.add(id);
        return next;
      });
      exitSelectMode();
      router.refresh();
    } catch (error) {
      setBulkDeleteError(
        error instanceof Error
          ? error.message
          : "Unable to delete selected plans.",
      );
    } finally {
      setBulkDeleting(false);
    }
  }

  async function copyCompanionLink(plan: Plan) {
    const url = `${window.location.origin}/plan/${plan.share_token}`;
    const copied = await copyText(url);
    if (copied) {
      setCopiedPlanId(plan.id);
      window.setTimeout(() => setCopiedPlanId(null), 1800);
    }
  }

  return (
    <main className={`plan-shell ${selectMode ? "plan-shell-has-savebar" : ""}`}>
      <PlanDashboardHeader
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        email={email}
        quota={quota}
      />

      <div className="dashboard-title-row plan-hub-title-row">
        <section className="dashboard-title">
          <h1>{plansTitle}</h1>
          <div className="dashboard-count-row">
            <p className="dashboard-heading-count">
              {activePlans.length}{" "}
              {activePlans.length === 1 ? "plan" : "plans"}
            </p>
            {activePlans.length > 0 && (
              <button
                className={`bulk-select-utility-btn ${selectMode ? "is-active" : ""}`}
                type="button"
                aria-pressed={selectMode}
                onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
              >
                {selectMode ? "Done" : "Select"}
              </button>
            )}
          </div>
        </section>
        <div className="dashboard-header-controls">
          {activePlans.length > 0 && (
            <div className="dashboard-filter-toolbar">
              <button
                className="dashboard-filter-toggle"
                type="button"
                aria-expanded={filtersOpen}
                aria-controls="plans-filter-panel"
                onClick={() => setFiltersOpen((current) => !current)}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M3 5h14M5.5 10h9M8 15h4" />
                </svg>
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </button>
              {filtersActive && (
                <button
                  className="dashboard-filter-reset"
                  type="button"
                  onClick={resetFilters}
                >
                  Reset
                </button>
              )}
            </div>
          )}
          <button
            className="new-chapter-toggle"
            type="button"
            onMouseEnter={() => void loadCreatePlanModal()}
            onFocus={() => void loadCreatePlanModal()}
            onClick={openCreateModal}
          >
            <span aria-hidden="true">+</span>
            New Plan
          </button>
        </div>
      </div>

      {activePlans.length > 0 && filtersOpen && (
        <div className="dashboard-filters">
          <section
            className="chapter-filter-panel"
            id="plans-filter-panel"
            aria-label="Filter and sort plans"
          >
            <div className="chapter-filter-bar">
              <label className="chapter-search-field">
                Search
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder="Search plans..."
                />
              </label>
              <label>
                Country
                <select
                  value={countryFilter}
                  onChange={(event) => setCountryFilter(event.target.value)}
                >
                  <option value="">All</option>
                  {countries.map((country) => (
                    <option key={country} value={country}>
                      {country}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Link
                <select
                  value={linkFilter}
                  onChange={(event) => setLinkFilter(event.target.value)}
                >
                  <option value="">All</option>
                  <option value="linked">Linked to Chapter</option>
                  <option value="standalone">Standalone</option>
                </select>
              </label>
              <label>
                Companion
                <select
                  value={companionFilter}
                  onChange={(event) => setCompanionFilter(event.target.value)}
                >
                  <option value="">All</option>
                  <option value="enabled">PIN Active</option>
                  <option value="private">Private</option>
                </select>
              </label>
              <label>
                Sort
                <select
                  value={sortBy}
                  onChange={(event) => setSortBy(event.target.value)}
                >
                  <option value="start-newest">Start Date (Newest)</option>
                  <option value="start-oldest">Start Date (Oldest)</option>
                  <option value="created">Recently Created</option>
                </select>
              </label>
            </div>
            <div className="chapter-filter-panel-footer">
              <span>
                {filteredPlans.length === 0
                  ? "No plans match your filters"
                  : `${filteredPlans.length} ${
                      filteredPlans.length === 1 ? "plan" : "plans"
                    } shown`}
              </span>
              <button type="button" onClick={() => setFiltersOpen(false)}>
                Done
              </button>
            </div>
          </section>
        </div>
      )}

      {filteredPlans.length ? (
        <section
          className={`plan-card-grid ${selectMode ? "is-bulk-selecting" : ""}`}
          aria-label="Plans"
        >
          {filteredPlans.map((plan) => {
            const isSelected = selectedIds.has(plan.id);
            return (
            <article
              className={`plan-card ${selectMode ? "is-selectable" : ""} ${isSelected ? "is-selected" : ""}`}
              key={plan.id}
              role={selectMode ? "checkbox" : undefined}
              aria-checked={selectMode ? isSelected : undefined}
              tabIndex={selectMode ? 0 : undefined}
              onClick={
                selectMode ? () => togglePlanSelection(plan.id) : undefined
              }
              onKeyDown={
                selectMode
                  ? (event) => {
                      if (event.key === "Enter" || event.key === " ") {
                        event.preventDefault();
                        togglePlanSelection(plan.id);
                      }
                    }
                  : undefined
              }
            >
              {selectMode && (
                <span
                  className={`bulk-card-checkbox ${isSelected ? "is-checked" : ""}`}
                  aria-hidden="true"
                >
                  {isSelected && (
                    <svg viewBox="0 0 16 16">
                      <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
                    </svg>
                  )}
                </span>
              )}
              <Link
                className="plan-card-cover"
                href={`/dashboard/plans/${plan.id}`}
                aria-label={`View ${plan.title}`}
                tabIndex={selectMode ? -1 : undefined}
                onClick={selectMode ? (event) => event.preventDefault() : undefined}
              >
                {plan.coverThumbnailUrl &&
                !failedCovers.has(plan.id) &&
                isUsableImageUrl(plan.coverThumbnailUrl) ? (
                  <Image
                    src={plan.coverThumbnailUrl}
                    alt=""
                    fill
                    decoding="async"
                    unoptimized
                    onError={() =>
                      setFailedCovers((current) =>
                        new Set(current).add(plan.id),
                      )
                    }
                    sizes="(max-width: 720px) 100vw, 33vw"
                  />
                ) : (
                  <span className="plan-card-cover-empty">
                    <BrandMark />
                    <small>{plan.country || `${plan.day_count ?? 0} days`}</small>
                  </span>
                )}
              </Link>
              <div className="plan-card-body">
                <div className="plan-card-topline">
                  <span>{plan.country || "Anywhere"}</span>
                  <span>
                    {plan.day_count ?? 0}{" "}
                    {(plan.day_count ?? 0) === 1 ? "day" : "days"}
                  </span>
                </div>
                <h2>
                  <Link
                    href={`/dashboard/plans/${plan.id}`}
                    tabIndex={selectMode ? -1 : undefined}
                    onClick={selectMode ? (event) => event.preventDefault() : undefined}
                  >
                    {plan.title}
                  </Link>
                </h2>
                <p className="plan-card-date">
                  {formatDateRange(plan.start_date, plan.end_date, "Dates not set")}
                </p>
                <div className="plan-card-badges">
                  <span
                    className={
                      plan.linked_chapter ? "plan-status-linked" : "plan-status"
                    }
                  >
                    {plan.linked_chapter
                      ? `Linked: ${plan.linked_chapter.title}`
                      : "Standalone"}
                  </span>
                  {plan.linked_chapter && plan.show_on_chapter && (
                    <span className="plan-card-pill">Shown on chapter</span>
                  )}
                  {plan.companion_enabled && (
                    <span className="plan-card-pill is-pin">PIN active</span>
                  )}
                </div>
              </div>
              <div className="plan-card-actions">
                <Link
                  href={`/dashboard/plans/${plan.id}/edit`}
                  tabIndex={selectMode ? -1 : undefined}
                  onClick={selectMode ? (event) => event.preventDefault() : undefined}
                >
                  Edit Plan
                </Link>
                {plan.companion_enabled && (
                  <button
                    type="button"
                    tabIndex={selectMode ? -1 : undefined}
                    onClick={
                      selectMode
                        ? (event) => event.preventDefault()
                        : () => void copyCompanionLink(plan)
                    }
                  >
                    {copiedPlanId === plan.id ? "Copied" : "Copy Companion Link"}
                  </button>
                )}
              </div>
            </article>
            );
          })}
        </section>
      ) : activePlans.length > 0 ? (
        <div className="empty-card">
          <p>No plans match these filters.</p>
          <span>Clear a filter to see more plans.</span>
        </div>
      ) : (
        <section className="plan-empty-state plan-hub-empty">
          <p className="plan-kicker">Start with the plan</p>
          <h2>Make a plan first.</h2>
          <p>
            Start manually or import from your AI chat, and link a photo chapter
            whenever you are ready.
          </p>
          <div className="plan-empty-state-actions">
            <button
              className="plan-primary-button"
              type="button"
              onMouseEnter={() => void loadCreatePlanModal()}
              onFocus={() => void loadCreatePlanModal()}
              onClick={openCreateModal}
            >
              Create your first plan
            </button>
          </div>
        </section>
      )}

      {selectMode && (
        <BulkActionBar
          selectedCount={selectedIds.size}
          totalCount={filteredPlans.length}
          entityLabel="plans"
          busy={bulkDeleting}
          onSelectAll={() =>
            setSelectedIds(new Set(filteredPlans.map((plan) => plan.id)))
          }
          onClear={() => setSelectedIds(new Set())}
          onCancel={exitSelectMode}
          onDelete={() => {
            setBulkDeleteError("");
            setConfirmDeleteOpen(true);
          }}
        />
      )}
      <BulkDeleteConfirmModal
        isOpen={confirmDeleteOpen}
        title={`Delete ${selectedPlans.length} ${selectedPlans.length === 1 ? "plan" : "plans"}?`}
        impactSummary={`This permanently removes ${selectedPlans.length} ${selectedPlans.length === 1 ? "plan" : "plans"}${selectedDayTotal > 0 ? ` and ${selectedDayTotal} ${selectedDayTotal === 1 ? "day" : "days"}` : ""} along with all stops inside them.`}
        reassurance="Linked photo chapters and subchapters stay completely untouched."
        deleting={bulkDeleting}
        error={bulkDeleteError}
        onCancel={() => {
          setConfirmDeleteOpen(false);
          setBulkDeleteError("");
        }}
        onConfirm={() => void confirmBulkDeletePlans()}
      />

      {createMounted && createOpen && (
        <CreatePlanModal
          onClose={() => setCreateOpen(false)}
          unlinkedChapters={unlinkedChapters}
          favoriteCountries={favoriteCountries}
        />
      )}
    </main>
  );
}

function isUsableImageUrl(value: string) {
  return /^https:\/\//i.test(value) || value.startsWith("/");
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const input = document.createElement("textarea");
    input.value = value;
    input.style.position = "fixed";
    input.style.opacity = "0";
    document.body.appendChild(input);
    input.select();
    const copied = document.execCommand("copy");
    input.remove();
    return copied;
  }
}
