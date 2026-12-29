"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import BrandMark from "@/components/BrandMark";
import BulkActionBar from "@/components/BulkActionBar";
import BulkDeleteConfirmModal from "@/components/BulkDeleteConfirmModal";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import { loadCreateVaultModal } from "@/lib/lazy-modals";
import { formatOwnerCollectionTitle } from "@/lib/profile";
import type { AccountQuotaUsage } from "@/lib/quotas";
import {
  formatVaultDateTime,
  type VaultLinkableChapterOption,
  type VaultLinkableFinanceOption,
  type VaultLinkablePlanOption,
  type VaultSummary,
} from "@/lib/vault-types";

const CreateVaultModal = dynamic(loadCreateVaultModal, { ssr: false });

export type VaultHubProps = {
  initialVaults: VaultSummary[];
  availablePlans: VaultLinkablePlanOption[];
  availableFinances: VaultLinkableFinanceOption[];
  availableChapters: VaultLinkableChapterOption[];
  favoriteCountries: string[];
  initialLinkPlanId?: string;
  initialLinkFinanceId?: string;
  initialLinkChapterId?: string;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  quota?: AccountQuotaUsage | null;
};

function formatDateRange(start: string | null, end: string | null): string {
  if (!start) return "";
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return iso;
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(y, m - 1, d, 12)));
  };
  if (!end || end === start) return fmt(start);
  return `${fmt(start)} - ${fmt(end)}`;
}

export default function VaultHub({
  initialVaults,
  availablePlans,
  availableFinances,
  availableChapters,
  favoriteCountries,
  initialLinkPlanId,
  initialLinkFinanceId,
  initialLinkChapterId,
  displayName,
  username,
  avatarUrl,
  email,
  quota,
}: VaultHubProps) {
  const router = useRouter();
  const hasPrefill = Boolean(
    initialLinkPlanId || initialLinkFinanceId || initialLinkChapterId,
  );

  const [createOpen, setCreateOpen] = useState(hasPrefill);
  const [createMounted, setCreateMounted] = useState(hasPrefill);
  const [failedCovers, setFailedCovers] = useState<Set<string>>(() => new Set());
  const [deletedVaultIds, setDeletedVaultIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");

  const [filtersOpen, setFiltersOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [linkFilter, setLinkFilter] = useState("");
  const [sortBy, setSortBy] = useState("upcoming");

  const activeVaults = useMemo(
    () => initialVaults.filter((v) => !deletedVaultIds.has(v.id)),
    [deletedVaultIds, initialVaults],
  );

  const filteredVaults = useMemo(() => {
    const query = searchQuery.trim().toLocaleLowerCase();
    const list = activeVaults.filter((vault) => {
      if (query) {
        const haystack = [
          vault.title,
          vault.country ?? "",
          vault.next_booking_title ?? "",
          vault.linked_plan?.title ?? "",
          vault.linked_finance?.title ?? "",
        ]
          .join(" ")
          .toLocaleLowerCase();
        if (!haystack.includes(query)) return false;
      }
      const isLinked = Boolean(
        vault.linked_plan || vault.linked_finance || vault.linked_chapter,
      );
      if (linkFilter === "linked" && !isLinked) return false;
      if (linkFilter === "standalone" && isLinked) return false;
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "title") return a.title.localeCompare(b.title);
      if (sortBy === "updated") return b.updated_at.localeCompare(a.updated_at);
      const aDate = a.start_date ?? a.next_booking_start_at ?? "9999-12-31";
      const bDate = b.start_date ?? b.next_booking_start_at ?? "9999-12-31";
      return aDate.localeCompare(bDate);
    });
  }, [activeVaults, linkFilter, searchQuery, sortBy]);

  const activeFilterCount =
    (searchQuery.trim() ? 1 : 0) + (linkFilter ? 1 : 0);
  const filtersActive = activeFilterCount > 0 || sortBy !== "upcoming";

  const hubTitle = formatOwnerCollectionTitle(displayName, "Vault");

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

  function toggleVaultSelection(vaultId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(vaultId)) next.delete(vaultId);
      else next.add(vaultId);
      return next;
    });
  }

  async function confirmBulkDeleteVaults() {
    if (bulkDeleting || selectedIds.size === 0) return;
    setBulkDeleting(true);
    setBulkDeleteError("");
    try {
      const response = await fetch("/api/vault/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vaultIds: [...selectedIds] }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        deletedIds?: string[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to delete selected Vaults.");
      }
      const removed = payload.deletedIds ?? [...selectedIds];
      setDeletedVaultIds((current) => {
        const next = new Set(current);
        for (const id of removed) next.add(id);
        return next;
      });
      exitSelectMode();
      router.refresh();
    } catch (err) {
      setBulkDeleteError(
        err instanceof Error ? err.message : "Unable to delete selected Vaults.",
      );
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <main
      className={`plan-shell vault-shell ${
        selectMode ? "plan-shell-has-savebar" : ""
      }`}
    >
      <PlanDashboardHeader
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        email={email}
        quota={quota}
      />

      <div className="dashboard-title-row plan-hub-title-row vault-hub-title-row">
        <section className="dashboard-title">
          <div className="vault-hub-heading-line">
            <h1>{hubTitle}</h1>
            <span className="workspace-menu-beta">BETA</span>
          </div>
          <div className="dashboard-count-row">
            <p className="dashboard-heading-count">
              {activeVaults.length}{" "}
              {activeVaults.length === 1 ? "vault" : "vaults"}
            </p>
            {activeVaults.length > 0 && (
              <button
                type="button"
                className={`bulk-select-utility-btn ${
                  selectMode ? "is-active" : ""
                }`}
                aria-pressed={selectMode}
                onClick={() => {
                  if (selectMode) exitSelectMode();
                  else setSelectMode(true);
                }}
              >
                {selectMode ? "Done" : "Select"}
              </button>
            )}
          </div>
        </section>

        <div className="dashboard-header-controls">
          {activeVaults.length > 0 && (
            <div className="dashboard-filter-toolbar">
              <button
                type="button"
                className="dashboard-filter-toggle"
                aria-expanded={filtersOpen}
                aria-controls="vault-filter-panel"
                onClick={() => setFiltersOpen((open) => !open)}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d="M3 5h14M5.5 10h9M8 15h4" />
                </svg>
                Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
              </button>
              {filtersActive && (
                <button
                  type="button"
                  className="dashboard-filter-reset"
                  onClick={() => {
                    setSearchQuery("");
                    setLinkFilter("");
                    setSortBy("upcoming");
                  }}
                >
                  Reset
                </button>
              )}
            </div>
          )}

          <button
            type="button"
            className="new-chapter-toggle"
            onMouseEnter={() => void loadCreateVaultModal()}
            onFocus={() => void loadCreateVaultModal()}
            onClick={openCreateModal}
          >
            <span aria-hidden="true">+</span>
            New Vault
          </button>
        </div>
      </div>

      {activeVaults.length > 0 && filtersOpen && (
        <div className="dashboard-filters">
          <section
            className="chapter-filter-panel"
            id="vault-filter-panel"
            aria-label="Filter and sort vaults"
          >
            <div className="chapter-filter-bar">
              <label className="chapter-search-field">
                Search
                <input
                  type="search"
                  placeholder="Search vaults, country, or booking..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </label>
              <label>
                Link
                <select
                  value={linkFilter}
                  onChange={(e) => setLinkFilter(e.target.value)}
                >
                  <option value="">All links</option>
                  <option value="linked">Linked to hiplah</option>
                  <option value="standalone">Standalone</option>
                </select>
              </label>
              <label>
                Sort
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value)}
                >
                  <option value="upcoming">Upcoming first</option>
                  <option value="updated">Recently updated</option>
                  <option value="title">Title (A-Z)</option>
                </select>
              </label>
            </div>
          </section>
        </div>
      )}

      {filteredVaults.length === 0 ? (
        <section className="vault-empty-panel">
          <h2>
            {activeVaults.length === 0
              ? "No booking vaults yet"
              : "No vaults match these filters"}
          </h2>
          <p>
            {activeVaults.length === 0
              ? "Store flight PNRs, hotel confirmations, local taxi addresses, and original ticket PDFs ready at the counter."
              : "Try clearing your search or filter selections."}
          </p>
        </section>
      ) : (
        <section className="vault-card-grid" aria-label="Your vaults">
          {filteredVaults.map((vault) => {
            const isSelected = selectedIds.has(vault.id);
            const showCover =
              Boolean(vault.coverThumbnailUrl) && !failedCovers.has(vault.id);
            const dateRange = formatDateRange(vault.start_date, vault.end_date);
            const metaParts = [vault.country, dateRange].filter(Boolean);

            return (
              <article
                key={vault.id}
                className={`vault-hub-card ${
                  selectMode ? "is-select-mode" : ""
                } ${isSelected ? "is-selected" : ""}`}
                onClick={
                  selectMode ? () => toggleVaultSelection(vault.id) : undefined
                }
              >
                {selectMode && (
                  <label
                    className="vault-card-checkbox"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      aria-label={`Select ${vault.title}`}
                      onChange={() => toggleVaultSelection(vault.id)}
                    />
                  </label>
                )}

                <div className="vault-hub-card-media">
                  {showCover && vault.coverThumbnailUrl ? (
                    <Image
                      src={vault.coverThumbnailUrl}
                      alt=""
                      fill
                      sizes="(max-width: 720px) 100vw, 420px"
                      decoding="async"
                      unoptimized
                      onError={() =>
                        setFailedCovers((prev) => new Set(prev).add(vault.id))
                      }
                    />
                  ) : (
                    <div className="vault-hub-card-emblem" aria-hidden="true">
                      <BrandMark />
                      <span>VAULT</span>
                    </div>
                  )}
                </div>

                <div className="vault-hub-card-body">
                  <div className="vault-hub-card-head">
                    <h2>
                      {selectMode ? (
                        vault.title
                      ) : (
                        <Link href={`/dashboard/vault/${vault.id}`}>
                          {vault.title}
                        </Link>
                      )}
                    </h2>
                    {metaParts.length > 0 && (
                      <p className="vault-hub-card-meta">
                        {metaParts.join(" · ")}
                      </p>
                    )}
                  </div>

                  <div className="vault-hub-card-stats">
                    <span>
                      {vault.booking_count}{" "}
                      {vault.booking_count === 1 ? "booking" : "bookings"}
                    </span>
                    <span>·</span>
                    <span>
                      {vault.shared_count > 0
                        ? `${vault.shared_count} shared`
                        : "All personal"}
                    </span>
                    {vault.free_cancel_upcoming_count > 0 && (
                      <>
                        <span>·</span>
                        <span className="vault-stat-accent">
                          {vault.free_cancel_upcoming_count} free cancel
                        </span>
                      </>
                    )}
                  </div>

                  {vault.next_booking_title && (
                    <p className="vault-hub-next-line">
                      <strong>Next:</strong> {vault.next_booking_title}
                      {vault.next_booking_start_at
                        ? ` · ${formatVaultDateTime(
                            vault.next_booking_start_at,
                            vault.next_booking_timezone,
                            { dateOnly: true },
                          )}`
                        : ""}
                    </p>
                  )}

                  {!selectMode && (
                    <div className="vault-hub-card-actions">
                      <Link
                        href={`/dashboard/vault/${vault.id}`}
                        className="plan-primary-button vault-card-open-btn"
                      >
                        Open Vault
                      </Link>
                      {vault.linked_plan && (
                        <Link
                          href={`/dashboard/plans/${vault.linked_plan.id}`}
                          className="plan-secondary-button vault-card-link-btn"
                        >
                          Plan ↗
                        </Link>
                      )}
                      {vault.linked_finance && (
                        <Link
                          href={`/dashboard/finance/${vault.linked_finance.id}`}
                          className="plan-secondary-button vault-card-link-btn"
                        >
                          Finance ↗
                        </Link>
                      )}
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      {selectMode && (
        <BulkActionBar
          selectedCount={selectedIds.size}
          totalCount={filteredVaults.length}
          entityLabel="vaults"
          busy={bulkDeleting}
          onSelectAll={() =>
            setSelectedIds(new Set(filteredVaults.map((v) => v.id)))
          }
          onClear={() => setSelectedIds(new Set())}
          onCancel={exitSelectMode}
          onDelete={() => setConfirmDeleteOpen(true)}
        />
      )}

      <BulkDeleteConfirmModal
        isOpen={confirmDeleteOpen}
        title={`Delete ${selectedIds.size} ${
          selectedIds.size === 1 ? "Vault" : "Vaults"
        }?`}
        impactSummary="All bookings and uploaded PDF/image ticket files inside the selected Vaults will be permanently deleted."
        reassurance="Your linked Plans, Expense Trackers, and Photo Chapters will stay untouched."
        deleting={bulkDeleting}
        error={bulkDeleteError}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={confirmBulkDeleteVaults}
      />

      {createMounted && (
        <CreateVaultModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          availablePlans={availablePlans}
          availableFinances={availableFinances}
          availableChapters={availableChapters}
          favoriteCountries={favoriteCountries}
          initialLinkPlanId={initialLinkPlanId}
          initialLinkFinanceId={initialLinkFinanceId}
          initialLinkChapterId={initialLinkChapterId}
        />
      )}
    </main>
  );
}
