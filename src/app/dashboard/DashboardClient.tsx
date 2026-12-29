"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  extractUniqueFilterCountries,
  formatCountriesDisplay,
  getChapterCountries,
  matchesCountryFilter,
} from "@/lib/countries";
import { formatDateRange } from "@/lib/dates";
import { formatOwnerCollectionTitle } from "@/lib/profile";
import { CHAPTER_CATEGORIES } from "@/lib/taxonomy";
import {
  MAX_CHAPTERS_PER_USER,
  MAX_STORAGE_BYTES_PER_USER,
  type AccountQuotaUsage,
} from "@/lib/quotas";
import type { ChapterVisibility } from "@/types/database";
import { formatVisibilityLabel } from "@/lib/visibility";
import BrandMark from "@/components/BrandMark";
import BulkActionBar from "@/components/BulkActionBar";
import BulkDeleteConfirmModal from "@/components/BulkDeleteConfirmModal";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import {
  loadChaptersCalendarModal,
  loadChaptersMapModal,
  loadCreateChapterModal,
  loadUnifiedCreateModal,
  loadUnifiedShareModal,
} from "@/lib/lazy-modals";
import type { StandalonePlanOption } from "@/components/CreateChapterModal";
import type { WorkspaceLinks } from "@/components/UnifiedWorkspaceHeader";

const ChaptersCalendarModal = dynamic(loadChaptersCalendarModal, {
  ssr: false,
});
const ChaptersMapModal = dynamic(loadChaptersMapModal, { ssr: false });
const CreateChapterModal = dynamic(loadCreateChapterModal, { ssr: false });
const UnifiedCreateModal = dynamic(loadUnifiedCreateModal, { ssr: false });
const UnifiedShareModal = dynamic(loadUnifiedShareModal, { ssr: false });

export type ModuleFilterValue = "" | "chapter" | "plan" | "vault" | "finance";

export type UnifiedHomeItem = {
  id: string;
  title: string;
  subtitle: string | null;
  country: string | null;
  countries?: string[];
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

type CardTarget = {
  primaryHref: string;
  footerHref: string;
  footerLabel: string;
  placeholderLabel: string;
};

function resolveCardTarget(item: UnifiedHomeItem): CardTarget {
  // Chapter is always the default click target (Presentation View)
  if (item.chapter) {
    const href = `/dashboard/chapters/${item.chapter.id}`;
    return {
      primaryHref: href,
      footerHref: href,
      footerLabel: "View Chapter",
      placeholderLabel: "No photos yet",
    };
  }

  // Standalone unlinked tool fallback
  if (item.plan) {
    const href = `/dashboard/plans/${item.plan.id}`;
    return {
      primaryHref: href,
      footerHref: href,
      footerLabel: "Open Plan",
      placeholderLabel: "Plan",
    };
  }
  if (item.vault) {
    const href = `/dashboard/vault/${item.vault.id}`;
    return {
      primaryHref: href,
      footerHref: href,
      footerLabel: "Open Vault",
      placeholderLabel: "Vault",
    };
  }
  const href = `/dashboard/finance/${item.finance!.id}`;
  return {
    primaryHref: href,
    footerHref: href,
    footerLabel: "Open Finance",
    placeholderLabel: "Finance",
  };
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

  const [shareTarget, setShareTarget] = useState<{
    title: string;
    links: WorkspaceLinks;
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
  const [shareMounted, setShareMounted] = useState(false);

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

  const countries = extractUniqueFilterCountries(activeItems);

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
        ...getChapterCountries(item),
        item.city,
        item.category,
      ].some((value) => value?.toLocaleLowerCase().includes(normalizedSearch));
    })
    .filter((item) => matchesCountryFilter(item, countryFilter))
    .filter((item) => !categoryFilter || item.category === categoryFilter)
    .filter((item) => {
      if (!moduleFilter) return true;
      if (moduleFilter === "chapter") return Boolean(item.chapter);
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
    href: resolveCardTarget(item).primaryHref,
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
    href: resolveCardTarget(item).primaryHref,
  }));

  function openShareModal(item: UnifiedHomeItem) {
    setShareMounted(true);
    setShareTarget({
      title: item.title,
      links: {
        chapterId: item.chapter?.id ?? null,
        planId: item.plan?.id ?? null,
        vaultId: item.vault?.id ?? null,
        trackerId: item.finance?.id ?? null,
      },
    });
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
                className={`bulk-select-utility-btn ${selectMode ? "is-active" : ""}`}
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

        {activeItems.length > 0 && (
          <div className="dashboard-header-controls chapters-hub-controls">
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
                <span>
                  Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
                </span>
              </button>
              <button
                className="dashboard-filter-toggle dashboard-toolbar-icon-btn"
                type="button"
                aria-label="Calendar"
                title="Calendar"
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
                <span className="dashboard-toolbar-label">Calendar</span>
              </button>
              <button
                className="dashboard-filter-toggle dashboard-toolbar-icon-btn"
                type="button"
                aria-label="Map"
                title="Map"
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
                <span className="dashboard-toolbar-label">Map</span>
              </button>
            </div>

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
        )}
      </div>

      {activeItems.length > 0 && (
        <div className="dashboard-filters">
          {filtersOpen && (
            <section
              className="chapter-filter-panel"
              id="dashboard-filter-panel"
              aria-label="Filter and sort entries"
            >
              <div className="chapter-filter-bar home-filter-bar">
                <label className="chapter-search-field">
                  Search
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search trips and chapters..."
                  />
                </label>
                <div className="home-filter-grid-2x2">
                  <label>
                    Category
                    <select
                      value={categoryFilter}
                      onChange={(event) =>
                        setCategoryFilter(event.target.value)
                      }
                    >
                      <option value="">All</option>
                      {CHAPTER_CATEGORIES.map((category) => (
                        <option key={category} value={category}>
                          {category}
                        </option>
                      ))}
                    </select>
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
                      <option value="chapter">Has Chapter</option>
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
                      <option value="event-newest">Newest</option>
                      <option value="event-oldest">Oldest</option>
                      <option value="created">Recently added</option>
                    </select>
                  </label>
                </div>
              </div>
              <div className="chapter-filter-panel-footer">
                <span>
                  {filteredItems.length === 0
                    ? "No entries match your filters"
                    : `${filteredItems.length} ${filteredItems.length === 1 ? "entry" : "entries"} shown`}
                </span>
                <div className="chapter-filter-panel-footer-actions">
                  {filtersActive && (
                    <button
                      type="button"
                      className="dashboard-filter-reset"
                      onClick={resetFilters}
                    >
                      Reset
                    </button>
                  )}
                  <button type="button" onClick={() => setFiltersOpen(false)}>
                    Done
                  </button>
                </div>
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
                ? "Start a trip workspace, a photo chapter, or a quick expense split."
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
                Start now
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
            const target = resolveCardTarget(item);
            const hasAnyModule = Boolean(
              item.chapter || item.plan || item.vault || item.finance,
            );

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
                    href={target.primaryHref}
                    aria-label={`Open ${item.title}`}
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
                        decoding="async"
                        unoptimized
                      />
                    ) : (
                      <span className="chapter-cover-placeholder">
                        <BrandMark className="brand-mark chapter-cover-placeholder-logo" />
                        <span className="chapter-cover-placeholder-copy">
                          {target.placeholderLabel}
                        </span>
                      </span>
                    )}
                  </Link>

                  <div className="chapter-card-body">
                    <Link
                      className="chapter-card-title"
                      href={target.primaryHref}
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

                    {(getChapterCountries(item).length > 0 || item.category) && (
                      <div className="chapter-taxonomy">
                        {getChapterCountries(item).length > 0 && (
                          <span>
                            {formatCountriesDisplay(getChapterCountries(item), {
                              maxVisible: 2,
                              separator: ", ",
                            })}
                          </span>
                        )}
                        {item.category && <span>{item.category}</span>}
                      </div>
                    )}
                  </div>
                </div>

                <div className="chapter-card-actions chapter-card-actions-unified">
                  <div className="chapter-card-actions-left">
                    {hasAnyModule && (
                      <div
                        className="home-module-pills"
                        aria-label="Active modules"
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
                            Chapter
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
                    )}
                  </div>
                  <button
                    type="button"
                    className="home-card-share-btn"
                    tabIndex={selectMode ? -1 : undefined}
                    onMouseEnter={() => void loadUnifiedShareModal()}
                    onFocus={() => void loadUnifiedShareModal()}
                    onClick={
                      selectMode
                        ? (event) => event.preventDefault()
                        : (event) => {
                            event.stopPropagation();
                            openShareModal(item);
                          }
                    }
                  >
                    Share
                  </button>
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

      {shareMounted && shareTarget && (
        <UnifiedShareModal
          title={shareTarget.title}
          links={shareTarget.links}
          onClose={() => setShareTarget(null)}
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
          onOpenChapterModal={() => {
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
