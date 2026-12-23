"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatDateRange, getLocalTodayDateString } from "@/lib/dates";
import { formatOwnerCollectionTitle } from "@/lib/profile";
import { CHAPTER_CATEGORIES } from "@/lib/taxonomy";
import {
  MAX_CHAPTERS_PER_USER,
  MAX_STORAGE_BYTES_PER_USER,
  type AccountQuotaUsage,
} from "@/lib/quotas";
import type { ChapterVisibility } from "@/types/database";
import { formatVisibilityLabel } from "@/lib/visibility";
import BulkActionBar from "@/components/BulkActionBar";
import BulkDeleteConfirmModal from "@/components/BulkDeleteConfirmModal";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import {
  loadChaptersCalendarModal,
  loadChaptersMapModal,
  loadCreateChapterModal,
  loadShareQrModal,
  loadUnifiedCreateModal,
} from "@/lib/lazy-modals";
import type { StandalonePlanOption } from "@/components/CreateChapterModal";

const ShareQrModal = dynamic(loadShareQrModal, { ssr: false });
const ChaptersCalendarModal = dynamic(loadChaptersCalendarModal, {
  ssr: false,
});
const ChaptersMapModal = dynamic(loadChaptersMapModal, { ssr: false });
const CreateChapterModal = dynamic(loadCreateChapterModal, { ssr: false });
const UnifiedCreateModal = dynamic(loadUnifiedCreateModal, { ssr: false });

export type ModuleFilterValue = "" | "journal" | "plan" | "vault" | "finance";

export type UnifiedHomeItem = {
  id: string;
  title: string;
  subtitle: string | null;
  country: string | null;
  region: string | null;
  city: string | null;
  category: string | null;
  startDate: string | null;
  endDate: string | null;
  createdAt: string;
  coverUrl: string | null;
  chapter: {
    id: string;
    shareToken: string;
    visibility: ChapterVisibility;
    photoCount: number;
    subchapterCount: number;
    viewCount: number;
  } | null;
  plan: {
    id: string;
    dayCount: number;
  } | null;
  vault: {
    id: string;
    bookingCount: number;
    needsReviewCount: number;
  } | null;
  finance: {
    id: string;
    baseCurrency: string;
  } | null;
};

type DefaultTarget = {
  href: string;
  label: string;
  module: "journal" | "plan" | "vault" | "finance";
};

function resolveDefaultTarget(
  item: UnifiedHomeItem,
  todayIso: string,
): DefaultTarget {
  const start = item.startDate;
  const end = item.endDate ?? item.startDate;

  // Pre-Trip: start_date > today and has Plan -> Plan
  if (start && start > todayIso && item.plan) {
    return {
      href: `/dashboard/plans/${item.plan.id}`,
      label: "Open Plan",
      module: "plan",
    };
  }

  // On Trip: start_date <= today <= end_date -> Vault (or Plan if no Vault)
  if (start && start <= todayIso && (!end || todayIso <= end)) {
    if (item.vault) {
      return {
        href: `/dashboard/vault/${item.vault.id}`,
        label: "Open Vault",
        module: "vault",
      };
    }
    if (item.plan) {
      return {
        href: `/dashboard/plans/${item.plan.id}`,
        label: "Open Plan",
        module: "plan",
      };
    }
  }

  // Post-Trip or Journal-only -> Journal
  if (item.chapter) {
    return {
      href: `/dashboard/chapters/${item.chapter.id}`,
      label: "Open Journal",
      module: "journal",
    };
  }

  // Standalone unlinked tool fallback
  if (item.plan) {
    return {
      href: `/dashboard/plans/${item.plan.id}`,
      label: "Open Plan",
      module: "plan",
    };
  }
  if (item.vault) {
    return {
      href: `/dashboard/vault/${item.vault.id}`,
      label: "Open Vault",
      module: "vault",
    };
  }
  return {
    href: `/dashboard/finance/${item.finance!.id}`,
    label: "Open Finance",
    module: "finance",
  };
}

function resolveShareFallbackHref(item: UnifiedHomeItem): string {
  if (item.plan) return `/dashboard/plans/${item.plan.id}/edit?tab=settings`;
  if (item.vault) return `/dashboard/vault/${item.vault.id}`;
  if (item.finance) return `/dashboard/finance/${item.finance.id}`;
  return "/dashboard";
}

export default function DashboardClient({
  items,
  initialModuleFilter = "",
  initialStorageBytes,
  displayName,
  username,
  avatarUrl,
  email,
  preferredCurrency = "SGD",
  favoriteCountries = [],
  standalonePlans = [],
}: {
  items: UnifiedHomeItem[];
  initialModuleFilter?: ModuleFilterValue;
  initialStorageBytes?: number;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  preferredCurrency?: string;
  favoriteCountries?: string[];
  standalonePlans?: StandalonePlanOption[];
}) {
  const router = useRouter();
  const todayIso = getLocalTodayDateString();

  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [shareQr, setShareQr] = useState<{
    title: string;
    url: string;
    linkCopied: boolean;
  } | null>(null);
  const [unifiedCreateOpen, setUnifiedCreateOpen] = useState(false);
  const [unifiedCreateMounted, setUnifiedCreateMounted] = useState(false);
  const [createChapterOpen, setCreateChapterOpen] = useState(false);
  const [createChapterMounted, setCreateChapterMounted] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(Boolean(initialModuleFilter));
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [calendarMounted, setCalendarMounted] = useState(false);
  const [mapMounted, setMapMounted] = useState(false);
  const [qrMounted, setQrMounted] = useState(false);

  const [searchQuery, setSearchQuery] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [moduleFilter, setModuleFilter] =
    useState<ModuleFilterValue>(initialModuleFilter);
  const [sortBy, setSortBy] = useState("event-newest");

  const [deletedChapterIds, setDeletedChapterIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [freedBytesTotal, setFreedBytesTotal] = useState(0);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedChapterIds, setSelectedChapterIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");

  const activeItems = items.filter(
    (item) => !item.chapter || !deletedChapterIds.has(item.chapter.id),
  );
  const chapterCount = activeItems.filter((item) => Boolean(item.chapter)).length;
  const liveQuota: AccountQuotaUsage | null =
    initialStorageBytes !== undefined
      ? {
          chapterCount,
          maxChapters: MAX_CHAPTERS_PER_USER,
          storageBytes: Math.max(0, initialStorageBytes - freedBytesTotal),
          maxStorageBytes: MAX_STORAGE_BYTES_PER_USER,
        }
      : null;

  const countries = [
    ...new Set(activeItems.map((item) => item.country).filter(Boolean)),
  ].sort();

  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const activeFilterCount =
    Number(Boolean(searchQuery.trim())) +
    Number(Boolean(countryFilter)) +
    Number(Boolean(categoryFilter)) +
    Number(Boolean(moduleFilter)) +
    Number(sortBy !== "event-newest");
  const filtersActive = activeFilterCount > 0;

  const homeTitle = formatOwnerCollectionTitle(displayName, "Home");

  const filteredItems = activeItems
    .filter((item) => {
      if (!normalizedSearch) return true;
      return [
        item.title,
        item.subtitle,
        item.country,
        item.city,
        item.category,
      ].some((value) => value?.toLocaleLowerCase().includes(normalizedSearch));
    })
    .filter((item) => !countryFilter || item.country === countryFilter)
    .filter((item) => !categoryFilter || item.category === categoryFilter)
    .filter((item) => {
      if (!moduleFilter) return true;
      if (moduleFilter === "journal") return Boolean(item.chapter);
      if (moduleFilter === "plan") return Boolean(item.plan);
      if (moduleFilter === "vault") return Boolean(item.vault);
      if (moduleFilter === "finance") return Boolean(item.finance);
      return true;
    })
    .toSorted((left, right) => {
      if (sortBy === "created") {
        return right.createdAt.localeCompare(left.createdAt);
      }
      if (sortBy === "event-oldest") {
        return (left.startDate ?? "9999").localeCompare(
          right.startDate ?? "9999",
        );
      }
      return (right.startDate ?? "").localeCompare(left.startDate ?? "");
    });

  const selectableItems = filteredItems.filter((item) => Boolean(item.chapter));
  const selectedChapterItems = activeItems.filter(
    (item) => item.chapter && selectedChapterIds.has(item.chapter.id),
  );
  const selectedSubchapterTotal = selectedChapterItems.reduce(
    (sum, item) => sum + (item.chapter?.subchapterCount ?? 0),
    0,
  );
  const selectedPhotoTotal = selectedChapterItems.reduce(
    (sum, item) => sum + (item.chapter?.photoCount ?? 0),
    0,
  );

  const calendarChapters = filteredItems.map((item) => ({
    id: item.id,
    title: item.title,
    startDate: item.startDate,
    endDate: item.endDate,
    coverUrl: item.coverUrl,
    href: resolveDefaultTarget(item, todayIso).href,
  }));

  const mapChapters = filteredItems.map((item) => ({
    id: item.id,
    title: item.title,
    coverUrl: item.coverUrl,
    startDate: item.startDate,
    endDate: item.endDate,
    city: item.city,
    region: item.region,
    country: item.country,
    href: resolveDefaultTarget(item, todayIso).href,
  }));

  async function copyLink(shareToken: string, title: string) {
    const url = `${window.location.origin}/c/${shareToken}`;
    const copied = await copyText(url);
    if (copied) {
      setCopiedToken(shareToken);
      window.setTimeout(() => {
        setCopiedToken((current) => (current === shareToken ? null : current));
      }, 2200);
    }
    setQrMounted(true);
    setShareQr({ title, url, linkCopied: copied });
  }

  function resetFilters() {
    setSearchQuery("");
    setCountryFilter("");
    setCategoryFilter("");
    setModuleFilter("");
    setSortBy("event-newest");
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedChapterIds(new Set());
    setConfirmDeleteOpen(false);
    setBulkDeleteError("");
  }

  function toggleChapterSelection(chapterId: string) {
    setSelectedChapterIds((current) => {
      const next = new Set(current);
      if (next.has(chapterId)) next.delete(chapterId);
      else next.add(chapterId);
      return next;
    });
  }

  async function confirmBulkDeleteChapters() {
    if (bulkDeleting || selectedChapterIds.size === 0) return;
    setBulkDeleting(true);
    setBulkDeleteError("");
    const ids = [...selectedChapterIds];
    try {
      const response = await fetch("/api/chapters/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chapterIds: ids }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        deletedIds?: string[];
        freedBytes?: number;
      };
      if (!response.ok) {
        throw new Error(
          payload.error ?? "Unable to delete the selected chapters.",
        );
      }
      const deleted = payload.deletedIds ?? ids;
      setDeletedChapterIds((current) => {
        const next = new Set(current);
        deleted.forEach((id) => next.add(id));
        return next;
      });
      if (typeof payload.freedBytes === "number" && payload.freedBytes > 0) {
        setFreedBytesTotal((total) => total + payload.freedBytes!);
      }
      exitSelectMode();
      router.refresh();
    } catch (error) {
      setBulkDeleteError(
        error instanceof Error
          ? error.message
          : "Unable to delete the selected chapters.",
      );
    } finally {
      setBulkDeleting(false);
    }
  }

  const chapterImpactParts = [
    `${selectedChapterItems.length} ${selectedChapterItems.length === 1 ? "chapter" : "chapters"}`,
    selectedSubchapterTotal > 0
      ? `${selectedSubchapterTotal} ${selectedSubchapterTotal === 1 ? "subchapter" : "subchapters"}`
      : null,
    selectedPhotoTotal > 0
      ? `${selectedPhotoTotal} ${selectedPhotoTotal === 1 ? "photo" : "photos"}`
      : null,
  ].filter(Boolean);

  return (
    <main
      className={`dashboard-shell ${selectMode ? "plan-shell-has-savebar" : ""}`}
    >
      <PlanDashboardHeader
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        email={email}
        quota={liveQuota}
      />

      <div className="dashboard-title-row chapters-hub-title-row">
        <section className="dashboard-title">
          <h1>{homeTitle}</h1>
          <div className="dashboard-count-row">
            <p className="dashboard-heading-count">
              {activeItems.length}{" "}
              {activeItems.length === 1 ? "entry" : "entries"}
            </p>
            {chapterCount > 0 && (
              <button
                className={`bulk-select-utility-btn chapters-select-desktop ${selectMode ? "is-active" : ""}`}
                type="button"
                aria-pressed={selectMode}
                onClick={() =>
                  selectMode ? exitSelectMode() : setSelectMode(true)
                }
              >
                {selectMode ? "Done" : "Select"}
              </button>
            )}
          </div>
        </section>

        <div className="dashboard-header-controls chapters-hub-controls">
          {activeItems.length > 0 && (
            <div className="dashboard-filter-toolbar chapters-utility-toolbar">
              <button
                className="dashboard-filter-toggle"
                type="button"
                aria-expanded={filtersOpen}
                aria-controls="dashboard-filter-panel"
                onClick={() => setFiltersOpen((current) => !current)}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M3 5h14M5.5 10h9M8 15h4" />
                </svg>
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </button>
              <button
                className="dashboard-filter-toggle"
                type="button"
                aria-haspopup="dialog"
                onMouseEnter={() => void loadChaptersCalendarModal()}
                onFocus={() => void loadChaptersCalendarModal()}
                onClick={() => {
                  setCalendarMounted(true);
                  setCalendarOpen(true);
                }}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M4 5.5h12v11H4zM4 8.5h12M7 3.5v4M13 3.5v4" />
                </svg>
                Calendar
              </button>
              <button
                className="dashboard-filter-toggle"
                type="button"
                aria-haspopup="dialog"
                onMouseEnter={() => void loadChaptersMapModal()}
                onFocus={() => void loadChaptersMapModal()}
                onClick={() => {
                  setMapMounted(true);
                  setMapOpen(true);
                }}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M3.5 5.5 7.5 4l5 2 4-1.5v10l-4 1.5-5-2-4 1.5zM7.5 4v10M12.5 6v10" />
                </svg>
                Map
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
              {chapterCount > 0 && (
                <button
                  className={`bulk-select-utility-btn chapters-select-mobile ${selectMode ? "is-active" : ""}`}
                  type="button"
                  aria-pressed={selectMode}
                  onClick={() =>
                    selectMode ? exitSelectMode() : setSelectMode(true)
                  }
                >
                  {selectMode ? "Done" : "Select"}
                </button>
              )}
            </div>
          )}

          <button
            className="new-chapter-toggle"
            type="button"
            onMouseEnter={() => void loadUnifiedCreateModal()}
            onFocus={() => void loadUnifiedCreateModal()}
            onClick={() => {
              setUnifiedCreateMounted(true);
              setUnifiedCreateOpen(true);
            }}
          >
            <span aria-hidden="true">+</span>
            New
          </button>
        </div>
      </div>

      {activeItems.length > 0 && (
        <div
          className="home-category-chips"
          role="group"
          aria-label="Filter by category"
        >
          <button
            type="button"
            className={`home-category-chip ${categoryFilter === "" ? "is-active" : ""}`}
            aria-pressed={categoryFilter === ""}
            onClick={() => setCategoryFilter("")}
          >
            All
          </button>
          {CHAPTER_CATEGORIES.map((category) => {
            const active = categoryFilter === category;
            return (
              <button
                key={category}
                type="button"
                className={`home-category-chip ${active ? "is-active" : ""}`}
                aria-pressed={active}
                onClick={() => setCategoryFilter(active ? "" : category)}
              >
                {category}
              </button>
            );
          })}
        </div>
      )}

      {activeItems.length > 0 && (
        <div className="dashboard-filters">
          {filtersOpen && (
            <section
              className="chapter-filter-panel"
              id="dashboard-filter-panel"
              aria-label="Filter and sort entries"
            >
              <div className="chapter-filter-bar">
                <label className="chapter-search-field">
                  Search
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search trips and entries..."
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
                      <option key={country} value={country!}>
                        {country}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  Module
                  <select
                    value={moduleFilter}
                    onChange={(event) =>
                      setModuleFilter(event.target.value as ModuleFilterValue)
                    }
                  >
                    <option value="">All modules</option>
                    <option value="journal">Has Journal</option>
                    <option value="plan">Has Plan</option>
                    <option value="vault">Has Vault</option>
                    <option value="finance">Has Finance</option>
                  </select>
                </label>
                <label>
                  Sort
                  <select
                    value={sortBy}
                    onChange={(event) => setSortBy(event.target.value)}
                  >
                    <option value="event-newest">Event Date (Newest)</option>
                    <option value="event-oldest">Event Date (Oldest)</option>
                    <option value="created">Recently Created</option>
                  </select>
                </label>
              </div>
              <div className="chapter-filter-panel-footer">
                <span>
                  {filteredItems.length === 0
                    ? "No entries match your filters"
                    : `${filteredItems.length} ${filteredItems.length === 1 ? "entry" : "entries"} shown`}
                </span>
                <button type="button" onClick={() => setFiltersOpen(false)}>
                  Done
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      <section
        className={`chapter-list dashboard-card-grid ${selectMode ? "is-bulk-selecting" : ""}`}
        aria-label="Your trips and entries"
      >
        {filteredItems.length === 0 ? (
          <div className="empty-card">
            <p>
              {activeItems.length === 0
                ? "No trips or entries yet."
                : "No entries match these filters."}
            </p>
            <span>
              {activeItems.length === 0
                ? "Start a trip workspace, a photo journal entry, or a quick expense split."
                : "Clear a filter to see more of your entries."}
            </span>
            {activeItems.length === 0 && (
              <button
                className="plan-primary-button dashboard-empty-create"
                type="button"
                onMouseEnter={() => void loadUnifiedCreateModal()}
                onFocus={() => void loadUnifiedCreateModal()}
                onClick={() => {
                  setUnifiedCreateMounted(true);
                  setUnifiedCreateOpen(true);
                }}
              >
                + New
              </button>
            )}
          </div>
        ) : (
          filteredItems.map((item) => {
            const chapterId = item.chapter?.id ?? null;
            const canSelect = Boolean(chapterId);
            const isSelected = Boolean(
              chapterId && selectedChapterIds.has(chapterId),
            );
            const defaultTarget = resolveDefaultTarget(item, todayIso);

            return (
              <article
                className={`chapter-card ${selectMode && canSelect ? "is-selectable" : ""} ${isSelected ? "is-selected" : ""}`}
                key={item.id}
                role={selectMode && canSelect ? "checkbox" : undefined}
                aria-checked={selectMode && canSelect ? isSelected : undefined}
                tabIndex={selectMode && canSelect ? 0 : undefined}
                onClick={
                  selectMode && chapterId
                    ? () => toggleChapterSelection(chapterId)
                    : undefined
                }
                onKeyDown={
                  selectMode && chapterId
                    ? (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          toggleChapterSelection(chapterId);
                        }
                      }
                    : undefined
                }
              >
                {selectMode && canSelect && (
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

                <div className="chapter-card-main">
                  <Link
                    className="chapter-card-cover"
                    href={defaultTarget.href}
                    aria-label={`${defaultTarget.label}: ${item.title}`}
                    tabIndex={selectMode ? -1 : undefined}
                    onClick={
                      selectMode ? (event) => event.preventDefault() : undefined
                    }
                  >
                    {item.coverUrl ? (
                      <Image
                        src={item.coverUrl}
                        alt=""
                        fill
                        sizes="(min-width: 1280px) 28vw, (min-width: 720px) 45vw, 112px"
                        unoptimized
                      />
                    ) : (
                      <span className="chapter-cover-placeholder">
                        <span aria-hidden="true">◇</span>
                        <span className="chapter-cover-placeholder-copy">
                          {item.chapter ? "No photos yet" : defaultTarget.module}
                        </span>
                      </span>
                    )}
                  </Link>

                  <div className="chapter-card-body">
                    <Link
                      className="chapter-card-title"
                      href={defaultTarget.href}
                      tabIndex={selectMode ? -1 : undefined}
                      onClick={
                        selectMode
                          ? (event) => event.preventDefault()
                          : undefined
                      }
                    >
                      <h2>{item.title}</h2>
                    </Link>
                    {item.subtitle && (
                      <p className="chapter-card-subtitle">{item.subtitle}</p>
                    )}
                    <div className="chapter-card-status-row">
                      {item.chapter && (
                        <span
                          className={`visibility-badge ${item.chapter.visibility === "profile" ? "visibility-badge-profile" : ""}`}
                        >
                          {formatVisibilityLabel(item.chapter.visibility)}
                        </span>
                      )}
                      {item.startDate ? (
                        <time dateTime={item.startDate}>
                          {formatDateRange(item.startDate, item.endDate)}
                        </time>
                      ) : (
                        <span>Undated</span>
                      )}
                    </div>

                    <div className="chapter-card-counts">
                      {item.chapter && (
                        <span>
                          {item.chapter.photoCount}{" "}
                          {item.chapter.photoCount === 1 ? "photo" : "photos"}
                        </span>
                      )}
                      {item.plan && (
                        <span>
                          {item.plan.dayCount}{" "}
                          {item.plan.dayCount === 1 ? "day" : "days"}
                        </span>
                      )}
                      {item.vault && (
                        <span>
                          {item.vault.bookingCount}{" "}
                          {item.vault.bookingCount === 1
                            ? "booking"
                            : "bookings"}
                        </span>
                      )}
                      {item.finance && !item.chapter && (
                        <span>{item.finance.baseCurrency}</span>
                      )}
                    </div>

                    {(item.country || item.category) && (
                      <div className="chapter-taxonomy">
                        {item.country && <span>{item.country}</span>}
                        {item.category && <span>{item.category}</span>}
                      </div>
                    )}

                    <div
                      className="home-module-pills"
                      aria-label="Active trip modules"
                    >
                      {item.chapter && (
                        <Link
                          className="home-module-pill"
                          href={`/dashboard/chapters/${item.chapter.id}`}
                          tabIndex={selectMode ? -1 : undefined}
                          onClick={(event) => {
                            if (selectMode) event.preventDefault();
                            else event.stopPropagation();
                          }}
                        >
                          Journal
                        </Link>
                      )}
                      {item.plan && (
                        <Link
                          className="home-module-pill"
                          href={`/dashboard/plans/${item.plan.id}`}
                          tabIndex={selectMode ? -1 : undefined}
                          onClick={(event) => {
                            if (selectMode) event.preventDefault();
                            else event.stopPropagation();
                          }}
                        >
                          Plan
                        </Link>
                      )}
                      {item.vault && (
                        <Link
                          className="home-module-pill"
                          href={`/dashboard/vault/${item.vault.id}`}
                          tabIndex={selectMode ? -1 : undefined}
                          title={
                            item.vault.needsReviewCount > 0
                              ? `${item.vault.needsReviewCount} forwarded email ${item.vault.needsReviewCount === 1 ? "needs" : "need"} review`
                              : undefined
                          }
                          onClick={(event) => {
                            if (selectMode) event.preventDefault();
                            else event.stopPropagation();
                          }}
                        >
                          Vault
                          {item.vault.needsReviewCount > 0 && (
                            <i
                              className="home-review-dot"
                              aria-label="Needs review"
                            />
                          )}
                        </Link>
                      )}
                      {item.finance && (
                        <Link
                          className="home-module-pill"
                          href={`/dashboard/finance/${item.finance.id}`}
                          tabIndex={selectMode ? -1 : undefined}
                          onClick={(event) => {
                            if (selectMode) event.preventDefault();
                            else event.stopPropagation();
                          }}
                        >
                          Finance
                        </Link>
                      )}
                    </div>
                  </div>
                </div>

                <div className="chapter-card-actions">
                  <Link
                    href={defaultTarget.href}
                    tabIndex={selectMode ? -1 : undefined}
                    onClick={
                      selectMode ? (event) => event.preventDefault() : undefined
                    }
                  >
                    {defaultTarget.label}
                  </Link>
                  {item.chapter ? (
                    <button
                      type="button"
                      tabIndex={selectMode ? -1 : undefined}
                      onMouseEnter={() => void loadShareQrModal()}
                      onFocus={() => void loadShareQrModal()}
                      onClick={
                        selectMode
                          ? (event) => event.preventDefault()
                          : () =>
                              void copyLink(
                                item.chapter!.shareToken,
                                item.title,
                              )
                      }
                    >
                      {copiedToken === item.chapter.shareToken
                        ? "Copied"
                        : "Share"}
                    </button>
                  ) : (
                    <Link
                      href={resolveShareFallbackHref(item)}
                      tabIndex={selectMode ? -1 : undefined}
                      onClick={
                        selectMode
                          ? (event) => event.preventDefault()
                          : undefined
                      }
                    >
                      Share
                    </Link>
                  )}
                </div>
              </article>
            );
          })
        )}
      </section>

      {selectMode && (
        <BulkActionBar
          selectedCount={selectedChapterIds.size}
          totalCount={selectableItems.length}
          entityLabel="chapters"
          busy={bulkDeleting}
          onSelectAll={() =>
            setSelectedChapterIds(
              new Set(
                selectableItems
                  .map((item) => item.chapter?.id)
                  .filter((id): id is string => Boolean(id)),
              ),
            )
          }
          onClear={() => setSelectedChapterIds(new Set())}
          onCancel={exitSelectMode}
          onDelete={() => {
            setBulkDeleteError("");
            setConfirmDeleteOpen(true);
          }}
        />
      )}

      <BulkDeleteConfirmModal
        isOpen={confirmDeleteOpen}
        title={`Delete ${selectedChapterItems.length} ${selectedChapterItems.length === 1 ? "chapter" : "chapters"}?`}
        impactSummary={`This permanently removes ${chapterImpactParts.join(", ")} and all stored photo versions.`}
        reassurance="Any linked hiplah plans, vaults, or finance trackers stay safe and remain accessible from Home."
        deleting={bulkDeleting}
        error={bulkDeleteError}
        onCancel={() => {
          setConfirmDeleteOpen(false);
          setBulkDeleteError("");
        }}
        onConfirm={() => void confirmBulkDeleteChapters()}
      />

      {qrMounted && (
        <ShareQrModal
          isOpen={Boolean(shareQr)}
          onClose={() => setShareQr(null)}
          url={shareQr?.url ?? ""}
          title={shareQr?.title}
          linkCopied={shareQr?.linkCopied}
        />
      )}
      {calendarMounted && (
        <ChaptersCalendarModal
          isOpen={calendarOpen}
          onClose={() => setCalendarOpen(false)}
          chapters={calendarChapters}
        />
      )}
      {mapMounted && (
        <ChaptersMapModal
          isOpen={mapOpen}
          onClose={() => setMapOpen(false)}
          chapters={mapChapters}
        />
      )}
      {unifiedCreateMounted && unifiedCreateOpen && (
        <UnifiedCreateModal
          onClose={() => setUnifiedCreateOpen(false)}
          onOpenJournalModal={() => {
            setCreateChapterMounted(true);
            setCreateChapterOpen(true);
          }}
          favoriteCountries={favoriteCountries}
          displayName={displayName}
          preferredCurrency={preferredCurrency}
          chapterLimitReached={chapterCount >= MAX_CHAPTERS_PER_USER}
        />
      )}
      {createChapterMounted && createChapterOpen && (
        <CreateChapterModal
          onClose={() => setCreateChapterOpen(false)}
          username={username}
          favoriteCountries={favoriteCountries}
          standalonePlans={standalonePlans}
        />
      )}
    </main>
  );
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
