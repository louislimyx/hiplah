"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { formatDateRange } from "@/lib/dates";
import { formatOwnerCollectionTitle } from "@/lib/profile";
import {
  MAX_CHAPTERS_PER_USER,
  MAX_STORAGE_BYTES_PER_USER,
  formatBytes,
} from "@/lib/quotas";
import type { Database } from "@/types/database";
import { formatVisibilityLabel } from "@/lib/visibility";
import BrandMark from "@/components/BrandMark";
import BulkActionBar from "@/components/BulkActionBar";
import BulkDeleteConfirmModal from "@/components/BulkDeleteConfirmModal";
import ProfileMenu from "@/components/ProfileMenu";
import WorkspaceMenu from "@/components/WorkspaceMenu";
import {
  loadChaptersCalendarModal,
  loadChaptersMapModal,
  loadCreateChapterModal,
  loadShareQrModal,
} from "@/lib/lazy-modals";
import type { StandalonePlanOption } from "@/components/CreateChapterModal";

const ShareQrModal = dynamic(loadShareQrModal, { ssr: false });
const ChaptersCalendarModal = dynamic(loadChaptersCalendarModal, { ssr: false });
const ChaptersMapModal = dynamic(loadChaptersMapModal, { ssr: false });
const CreateChapterModal = dynamic(loadCreateChapterModal, { ssr: false });

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];

export type DashboardChapter = ChapterRow & {
  photoCount: number;
  subchapterCount: number;
  coverUrl: string | null;
};

export default function DashboardClient({
  chapters,
  initialStorageBytes,
  usageLabel,
  displayName,
  username,
  avatarUrl,
  email,
  favoriteCountries = [],
  standalonePlans = [],
}: {
  chapters: DashboardChapter[];
  initialStorageBytes?: number;
  usageLabel: string;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  favoriteCountries?: string[];
  standalonePlans?: StandalonePlanOption[];
}) {
  const router = useRouter();
  const [copiedToken, setCopiedToken] = useState<string | null>(null);
  const [shareQr, setShareQr] = useState<{
    title: string;
    url: string;
    linkCopied: boolean;
  } | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [createMounted, setCreateMounted] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [mapOpen, setMapOpen] = useState(false);
  const [calendarMounted, setCalendarMounted] = useState(false);
  const [mapMounted, setMapMounted] = useState(false);
  const [qrMounted, setQrMounted] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [regionFilter, setRegionFilter] = useState("");
  const [countryFilter, setCountryFilter] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [sortBy, setSortBy] = useState("event-newest");
  const [deletedChapterIds, setDeletedChapterIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [freedBytesTotal, setFreedBytesTotal] = useState(0);
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");
  const activeChapters = chapters.filter(
    (chapter) => !deletedChapterIds.has(chapter.id),
  );
  const liveUsageLabel =
    initialStorageBytes !== undefined
      ? `${activeChapters.length} / ${MAX_CHAPTERS_PER_USER} chapters · ${formatBytes(Math.max(0, initialStorageBytes - freedBytesTotal))} / ${formatBytes(MAX_STORAGE_BYTES_PER_USER)} storage`
      : usageLabel;
  const regions = [...new Set(activeChapters.map((chapter) => chapter.region).filter(Boolean))].sort();
  const countries = [...new Set(activeChapters.map((chapter) => chapter.country).filter(Boolean))].sort();
  const categories = [...new Set(activeChapters.map((chapter) => chapter.category).filter(Boolean))].sort();
  const normalizedSearch = searchQuery.trim().toLocaleLowerCase();
  const activeFilterCount =
    Number(Boolean(searchQuery.trim())) +
    Number(Boolean(regionFilter)) +
    Number(Boolean(countryFilter)) +
    Number(Boolean(categoryFilter)) +
    Number(sortBy !== "event-newest");
  const filtersActive = activeFilterCount > 0;
  const dashboardTitle = formatOwnerCollectionTitle(displayName, "Chapters");
  const filteredChapters = activeChapters
    .filter((chapter) => {
      if (!normalizedSearch) return true;
      return [
        chapter.title,
        chapter.subtitle,
        chapter.country,
        chapter.city,
      ].some((value) => value?.toLocaleLowerCase().includes(normalizedSearch));
    })
    .filter((chapter) => !regionFilter || chapter.region === regionFilter)
    .filter((chapter) => !countryFilter || chapter.country === countryFilter)
    .filter((chapter) => !categoryFilter || chapter.category === categoryFilter)
    .toSorted((left, right) => {
      if (sortBy === "created") {
        return right.created_at.localeCompare(left.created_at);
      }
      if (sortBy === "event-oldest") {
        return (left.event_date ?? "9999").localeCompare(right.event_date ?? "9999");
      }
      return (right.event_date ?? "").localeCompare(left.event_date ?? "");
    });
  const selectedChapters = activeChapters.filter((chapter) =>
    selectedIds.has(chapter.id),
  );
  const selectedSubchapterTotal = selectedChapters.reduce(
    (sum, chapter) => sum + chapter.subchapterCount,
    0,
  );
  const selectedPhotoTotal = selectedChapters.reduce(
    (sum, chapter) => sum + chapter.photoCount,
    0,
  );
  const calendarChapters = filteredChapters.map((chapter) => ({
    id: chapter.id,
    title: chapter.title,
    startDate: chapter.event_date,
    endDate: chapter.end_date,
    coverUrl: chapter.coverUrl,
    href: `/c/${chapter.share_token}`,
  }));
  const mapChapters = filteredChapters.map((chapter) => ({
    id: chapter.id,
    title: chapter.title,
    coverUrl: chapter.coverUrl,
    startDate: chapter.event_date,
    endDate: chapter.end_date,
    city: chapter.city,
    region: chapter.region,
    country: chapter.country,
    href: `/c/${chapter.share_token}`,
  }));

  async function copyLink(token: string, title: string) {
    const url = `${window.location.origin}/c/${token}`;
    setQrMounted(true);
    setShareQr({ title, url, linkCopied: false });
    const copied = await copyText(url);
    if (copied) {
      setShareQr((current) =>
        current?.url === url ? { ...current, linkCopied: true } : current,
      );
    }
    if (copied) {
      setCopiedToken(token);
      window.setTimeout(() => setCopiedToken(null), 1800);
    }
  }

  function resetFilters() {
    setSearchQuery("");
    setRegionFilter("");
    setCountryFilter("");
    setCategoryFilter("");
    setSortBy("event-newest");
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setConfirmDeleteOpen(false);
    setBulkDeleteError("");
  }

  function toggleChapterSelection(chapterId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(chapterId)) next.delete(chapterId);
      else next.add(chapterId);
      return next;
    });
  }

  async function confirmBulkDeleteChapters() {
    if (bulkDeleting || selectedIds.size === 0) return;
    setBulkDeleting(true);
    setBulkDeleteError("");
    try {
      const response = await fetch("/api/chapters/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chapterIds: [...selectedIds] }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        deletedIds?: string[];
        freedBytes?: number;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to delete selected chapters.");
      }
      const removed = payload.deletedIds ?? [...selectedIds];
      setDeletedChapterIds((current) => {
        const next = new Set(current);
        for (const id of removed) next.add(id);
        return next;
      });
      setFreedBytesTotal((current) => current + Number(payload.freedBytes ?? 0));
      exitSelectMode();
      router.refresh();
    } catch (error) {
      setBulkDeleteError(
        error instanceof Error
          ? error.message
          : "Unable to delete selected chapters.",
      );
    } finally {
      setBulkDeleting(false);
    }
  }

  const chapterImpactParts = [
    `${selectedChapters.length} ${selectedChapters.length === 1 ? "chapter" : "chapters"}`,
    selectedSubchapterTotal > 0
      ? `${selectedSubchapterTotal} ${selectedSubchapterTotal === 1 ? "subchapter" : "subchapters"}`
      : null,
    selectedPhotoTotal > 0
      ? `${selectedPhotoTotal} ${selectedPhotoTotal === 1 ? "photo" : "photos"}`
      : null,
  ].filter(Boolean);

  return (
    <main className={`dashboard-shell ${selectMode ? "plan-shell-has-savebar" : ""}`}>
      <header className="dashboard-header">
        <Link className="auth-brand" href="/dashboard" aria-label="hiplah dashboard">
          <BrandMark />
          <span>hiplah</span>
        </Link>
        <nav className="dashboard-nav-links" aria-label="Dashboard navigation">
          <span className="dashboard-usage">
            <span className="dashboard-usage-label">Quota:</span>
            <span>{liveUsageLabel}</span>
          </span>
          <ProfileMenu
            displayName={displayName}
            username={username}
            avatarUrl={avatarUrl}
            email={email}
          />
          <WorkspaceMenu />
        </nav>
      </header>

      <div className="dashboard-title-row">
        <section className="dashboard-title">
          <h1>{dashboardTitle}</h1>
          <p className="dashboard-heading-count">
            {activeChapters.length} {activeChapters.length === 1 ? "chapter" : "chapters"}
          </p>
          <p className="dashboard-mobile-usage">
            <span className="dashboard-usage-label">Quota:</span>
            <span>{liveUsageLabel}</span>
          </p>
        </section>
        <div className="dashboard-header-controls">
          {activeChapters.length > 0 && (
            <div className="dashboard-filter-toolbar">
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
            <button
              className={`dashboard-filter-toggle ${selectMode ? "is-active" : ""}`}
              type="button"
              aria-pressed={selectMode}
              onClick={() => (selectMode ? exitSelectMode() : setSelectMode(true))}
            >
              {selectMode ? "Done" : "Select"}
            </button>
            {filtersActive && (
              <button className="dashboard-filter-reset" type="button" onClick={resetFilters}>
                Reset
              </button>
            )}
            </div>
          )}
          {activeChapters.length >= MAX_CHAPTERS_PER_USER ? (
            <span className="new-chapter-limit">Chapter limit reached</span>
          ) : (
            <button
              className="new-chapter-toggle"
              type="button"
              onMouseEnter={() => void loadCreateChapterModal()}
              onFocus={() => void loadCreateChapterModal()}
              onClick={() => {
                setCreateMounted(true);
                setCreateOpen(true);
              }}
            >
              <span aria-hidden="true">+</span>
              New Chapter
            </button>
          )}
        </div>
      </div>

      {activeChapters.length > 0 && (
        <div className="dashboard-filters">
          {filtersOpen && (
            <section
              className="chapter-filter-panel"
              id="dashboard-filter-panel"
              aria-label="Filter and sort chapters"
            >
              <div className="chapter-filter-bar">
                <label className="chapter-search-field">
                  Search
                  <input
                    type="search"
                    value={searchQuery}
                    onChange={(event) => setSearchQuery(event.target.value)}
                    placeholder="Search chapters..."
                  />
                </label>
                <label>
                  Region
                  <select value={regionFilter} onChange={(event) => setRegionFilter(event.target.value)}>
                    <option value="">All</option>
                    {regions.map((region) => <option key={region} value={region!}>{region}</option>)}
                  </select>
                </label>
                <label>
                  Country
                  <select value={countryFilter} onChange={(event) => setCountryFilter(event.target.value)}>
                    <option value="">All</option>
                    {countries.map((country) => <option key={country} value={country!}>{country}</option>)}
                  </select>
                </label>
                <label>
                  Category
                  <select value={categoryFilter} onChange={(event) => setCategoryFilter(event.target.value)}>
                    <option value="">All</option>
                    {categories.map((category) => <option key={category} value={category!}>{category}</option>)}
                  </select>
                </label>
                <label>
                  Sort
                  <select value={sortBy} onChange={(event) => setSortBy(event.target.value)}>
                    <option value="event-newest">Event Date (Newest)</option>
                    <option value="event-oldest">Event Date (Oldest)</option>
                    <option value="created">Recently Created</option>
                  </select>
                </label>
              </div>
              <div className="chapter-filter-panel-footer">
                <span>
                  {filteredChapters.length === 0
                    ? "No chapters match your filters"
                    : `${filteredChapters.length} ${filteredChapters.length === 1 ? "chapter" : "chapters"} shown`}
                </span>
                <button type="button" onClick={() => setFiltersOpen(false)}>Done</button>
              </div>
            </section>
          )}
        </div>
      )}

      <section
        className={`chapter-list dashboard-card-grid ${selectMode ? "is-bulk-selecting" : ""}`}
        aria-label="Your chapters"
      >
          {filteredChapters.length === 0 ? (
            <div className="empty-card">
              <p>{activeChapters.length === 0 ? "No chapters yet." : "No chapters match these filters."}</p>
              <span>{activeChapters.length === 0 ? "Create the first one to begin your visual diary." : "Clear a filter to see more chapters."}</span>
              {activeChapters.length === 0 && (
                <button
                  className="plan-primary-button dashboard-empty-create"
                  type="button"
                  onMouseEnter={() => void loadCreateChapterModal()}
                  onFocus={() => void loadCreateChapterModal()}
                  onClick={() => {
                    setCreateMounted(true);
                    setCreateOpen(true);
                  }}
                >
                  Create your first chapter
                </button>
              )}
            </div>
          ) : (
            filteredChapters.map((chapter) => {
              const isSelected = selectedIds.has(chapter.id);
              return (
              <article
                className={`chapter-card ${selectMode ? "is-selectable" : ""} ${isSelected ? "is-selected" : ""}`}
                key={chapter.id}
                role={selectMode ? "checkbox" : undefined}
                aria-checked={selectMode ? isSelected : undefined}
                tabIndex={selectMode ? 0 : undefined}
                onClick={
                  selectMode
                    ? () => toggleChapterSelection(chapter.id)
                    : undefined
                }
                onKeyDown={
                  selectMode
                    ? (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          toggleChapterSelection(chapter.id);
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
                <div className="chapter-card-main">
                  <Link
                    className="chapter-card-cover"
                    href={`/c/${chapter.share_token}`}
                    aria-label={`View ${chapter.title}`}
                    tabIndex={selectMode ? -1 : undefined}
                    onClick={selectMode ? (event) => event.preventDefault() : undefined}
                  >
                    {chapter.coverUrl ? (
                      <Image
                        src={chapter.coverUrl}
                        alt=""
                        fill
                        sizes="(min-width: 1280px) 28vw, (min-width: 720px) 45vw, 112px"
                        unoptimized
                      />
                    ) : (
                      <span className="chapter-cover-placeholder">
                        <span aria-hidden="true">◇</span>
                        <span className="chapter-cover-placeholder-copy">No photos yet</span>
                      </span>
                    )}
                  </Link>
                  <div className="chapter-card-body">
                    <Link
                      className="chapter-card-title"
                      href={`/c/${chapter.share_token}`}
                      tabIndex={selectMode ? -1 : undefined}
                      onClick={selectMode ? (event) => event.preventDefault() : undefined}
                    >
                      <h2>{chapter.title}</h2>
                    </Link>
                    {chapter.subtitle && <p className="chapter-card-subtitle">{chapter.subtitle}</p>}
                    <div className="chapter-card-status-row">
                      <span
                        className={`visibility-badge ${chapter.visibility === "profile" ? "visibility-badge-profile" : ""}`}
                      >
                        {formatVisibilityLabel(chapter.visibility)}
                      </span>
                      {chapter.event_date ? (
                        <time dateTime={chapter.event_date}>
                          {formatDateRange(chapter.event_date, chapter.end_date)}
                        </time>
                      ) : (
                        <span>Undated</span>
                      )}
                    </div>
                    <div className="chapter-card-counts">
                      <span>{chapter.photoCount} {chapter.photoCount === 1 ? "photo" : "photos"}</span>
                      {chapter.subchapterCount > 0 && (
                        <span>{chapter.subchapterCount} {chapter.subchapterCount === 1 ? "subchapter" : "subchapters"}</span>
                      )}
                      <span>{chapter.view_count} {chapter.view_count === 1 ? "view" : "views"}</span>
                    </div>
                    {(chapter.country || chapter.category) && (
                      <div className="chapter-taxonomy">
                        {chapter.country && <span>{chapter.country}</span>}
                        {chapter.category && <span>{chapter.category}</span>}
                      </div>
                    )}
                  </div>
                </div>
                <div className="chapter-card-actions">
                  <Link
                    href={`/dashboard/chapters/${chapter.id}`}
                    tabIndex={selectMode ? -1 : undefined}
                    onClick={selectMode ? (event) => event.preventDefault() : undefined}
                  >
                    Edit / Add Photos
                  </Link>
                  <button
                    type="button"
                    tabIndex={selectMode ? -1 : undefined}
                    onMouseEnter={() => void loadShareQrModal()}
                    onFocus={() => void loadShareQrModal()}
                    onClick={
                      selectMode
                        ? (event) => event.preventDefault()
                        : () => copyLink(chapter.share_token, chapter.title)
                    }
                  >
                    {copiedToken === chapter.share_token ? "Copied" : "Copy link"}
                  </button>
                </div>
              </article>
              );
            })
          )}
      </section>
      {selectMode && (
        <BulkActionBar
          selectedCount={selectedIds.size}
          totalCount={filteredChapters.length}
          entityLabel="chapters"
          busy={bulkDeleting}
          onSelectAll={() =>
            setSelectedIds(new Set(filteredChapters.map((chapter) => chapter.id)))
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
        title={`Delete ${selectedChapters.length} ${selectedChapters.length === 1 ? "chapter" : "chapters"}?`}
        impactSummary={`This permanently removes ${chapterImpactParts.join(", ")} and all stored photo versions.`}
        reassurance="Any linked hiplah plans stay safe and become standalone."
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
      {createMounted && createOpen && (
        <CreateChapterModal
          onClose={() => setCreateOpen(false)}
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
