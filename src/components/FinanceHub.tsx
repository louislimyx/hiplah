"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import BrandMark from "@/components/BrandMark";
import BulkActionBar from "@/components/BulkActionBar";
import BulkDeleteConfirmModal from "@/components/BulkDeleteConfirmModal";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import QuickCurrencyConverter from "@/components/QuickCurrencyConverter";
import {
  formatMinorAmount,
  SUPPORTED_CURRENCIES,
} from "@/lib/financeMath";
import { saveCurrencyPreferences } from "@/lib/financeClientRates";
import { loadCreateExpenseTrackerModal } from "@/lib/lazy-modals";
import { formatOwnerCollectionTitle } from "@/lib/profile";
import type {
  ExpenseTrackerSummary,
  LinkableChapterOption,
  LinkablePlanOption,
} from "@/lib/finance-types";

const CreateExpenseTrackerModal = dynamic(loadCreateExpenseTrackerModal, {
  ssr: false,
});

export type FinanceHubProps = {
  initialTrackers: ExpenseTrackerSummary[];
  availablePlans: LinkablePlanOption[];
  availableChapters: LinkableChapterOption[];
  initialPreferredCurrency: string;
  initialQuickConverterCurrency: string | null;
  initialLinkPlanId?: string;
  initialLinkChapterId?: string;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
};

export default function FinanceHub({
  initialTrackers,
  availablePlans,
  availableChapters,
  initialPreferredCurrency,
  initialQuickConverterCurrency,
  initialLinkPlanId,
  initialLinkChapterId,
  displayName,
  username,
  avatarUrl,
  email,
}: FinanceHubProps) {
  const router = useRouter();
  const hasPrefillLink = Boolean(initialLinkPlanId || initialLinkChapterId);

  const [preferredCurrency, setPreferredCurrency] = useState(
    initialPreferredCurrency || "USD",
  );
  const [converterOpen, setConverterOpen] = useState(true);
  const [createOpen, setCreateOpen] = useState(hasPrefillLink);
  const [createMounted, setCreateMounted] = useState(hasPrefillLink);
  const [failedCovers, setFailedCovers] = useState<Set<string>>(
    () => new Set(),
  );

  // Bulk delete state
  const [deletedTrackerIds, setDeletedTrackerIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");

  const activeTrackers = initialTrackers.filter(
    (tracker) => !deletedTrackerIds.has(tracker.id),
  );
  const hubTitle = formatOwnerCollectionTitle(displayName, "Finance");

  function openCreateModal() {
    setCreateMounted(true);
    setCreateOpen(true);
  }

  function handlePreferredCurrencyChange(nextCurrency: string) {
    setPreferredCurrency(nextCurrency);
    void saveCurrencyPreferences({ preferred_currency: nextCurrency });
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setConfirmDeleteOpen(false);
    setBulkDeleteError("");
  }

  function toggleTrackerSelection(trackerId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(trackerId)) next.delete(trackerId);
      else next.add(trackerId);
      return next;
    });
  }

  async function confirmBulkDeleteTrackers() {
    if (bulkDeleting || selectedIds.size === 0) return;
    setBulkDeleting(true);
    setBulkDeleteError("");
    try {
      const response = await fetch("/api/finance/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ trackerIds: [...selectedIds] }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        deletedIds?: string[];
      };
      if (!response.ok) {
        throw new Error(
          payload.error ?? "Unable to delete selected expense trackers.",
        );
      }
      const removed = payload.deletedIds ?? [...selectedIds];
      setDeletedTrackerIds((current) => {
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
          : "Unable to delete selected expense trackers.",
      );
    } finally {
      setBulkDeleting(false);
    }
  }

  return (
    <main
      className={`plan-shell finance-shell ${
        selectMode ? "plan-shell-has-savebar" : ""
      }`}
    >
      <PlanDashboardHeader
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        email={email}
      />

      <div className="dashboard-title-row plan-hub-title-row">
        <section className="dashboard-title">
          <h1>{hubTitle}</h1>
          <p className="dashboard-heading-count">
            {activeTrackers.length}{" "}
            {activeTrackers.length === 1 ? "tracker" : "trackers"}
          </p>
        </section>

        <div className="dashboard-header-controls finance-hub-controls">
          <div className="finance-pref-currency-wrap">
            <label
              className="sr-only"
              htmlFor="finance-preferred-currency"
            >
              Preferred base currency
            </label>
            <select
              id="finance-preferred-currency"
              className="finance-select finance-header-currency-select"
              aria-label="Preferred base currency"
              title="Preferred base currency"
              value={preferredCurrency}
              onChange={(event) =>
                handlePreferredCurrencyChange(event.target.value)
              }
            >
              {SUPPORTED_CURRENCIES.map((item) => (
                <option key={item.code} value={item.code}>
                  Base: {item.code}
                </option>
              ))}
            </select>
          </div>

          {activeTrackers.length > 0 && (
            <button
              className={`dashboard-filter-toggle ${selectMode ? "is-active" : ""}`}
              type="button"
              aria-pressed={selectMode}
              onClick={() =>
                selectMode ? exitSelectMode() : setSelectMode(true)
              }
            >
              {selectMode ? "Done" : "Select"}
            </button>
          )}

          <button
            className="new-chapter-toggle"
            type="button"
            onMouseEnter={() => void loadCreateExpenseTrackerModal()}
            onFocus={() => void loadCreateExpenseTrackerModal()}
            onClick={openCreateModal}
          >
            <span aria-hidden="true">+</span>
            New Expense Tracker
          </button>
        </div>
      </div>

      <section
        className="finance-converter-section"
        aria-label="Quick currency converter"
      >
        <button
          type="button"
          className="finance-converter-toggle"
          aria-expanded={converterOpen}
          onClick={() => setConverterOpen((v) => !v)}
        >
          <span>
            <span className="plan-kicker">QUICK FX</span>
            <strong>Currency Converter</strong>
          </span>
          <span className="finance-converter-toggle-label">
            {converterOpen ? "Hide" : "Show"}
            <svg
              className={converterOpen ? "is-expanded" : ""}
              viewBox="0 0 16 16"
              width="14"
              height="14"
              aria-hidden="true"
            >
              <path
                d="m4 6 4 4 4-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </span>
        </button>

        {converterOpen && (
          <QuickCurrencyConverter
            baseCurrency={preferredCurrency}
            initialForeignCurrency={initialQuickConverterCurrency}
            compact
          />
        )}
      </section>

      {activeTrackers.length > 0 ? (
        <section
          className={`plan-card-grid ${selectMode ? "is-bulk-selecting" : ""}`}
          aria-label="Expense trackers"
        >
          {activeTrackers.map((tracker) => {
            const isSelected = selectedIds.has(tracker.id);
            return (
              <article
                className={`plan-card ${selectMode ? "is-selectable" : ""} ${
                  isSelected ? "is-selected" : ""
                }`}
                key={tracker.id}
                role={selectMode ? "checkbox" : undefined}
                aria-checked={selectMode ? isSelected : undefined}
                tabIndex={selectMode ? 0 : undefined}
                onClick={
                  selectMode
                    ? () => toggleTrackerSelection(tracker.id)
                    : undefined
                }
                onKeyDown={
                  selectMode
                    ? (event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          toggleTrackerSelection(tracker.id);
                        }
                      }
                    : undefined
                }
              >
                {selectMode && (
                  <span
                    className={`bulk-card-checkbox ${
                      isSelected ? "is-checked" : ""
                    }`}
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
                  href={`/dashboard/finance/${tracker.id}`}
                  aria-label={`Open ${tracker.title}`}
                  tabIndex={selectMode ? -1 : undefined}
                  onClick={
                    selectMode ? (event) => event.preventDefault() : undefined
                  }
                >
                  {tracker.coverThumbnailUrl &&
                  !failedCovers.has(tracker.id) &&
                  isUsableImageUrl(tracker.coverThumbnailUrl) ? (
                    <Image
                      src={tracker.coverThumbnailUrl}
                      alt=""
                      fill
                      unoptimized
                      onError={() =>
                        setFailedCovers((current) =>
                          new Set(current).add(tracker.id),
                        )
                      }
                      sizes="(max-width: 720px) 100vw, 33vw"
                    />
                  ) : (
                    <span className="plan-card-cover-empty">
                      <BrandMark />
                      <small>{tracker.base_currency}</small>
                    </span>
                  )}
                </Link>

                <div className="plan-card-body">
                  <div className="plan-card-topline">
                    <span>{tracker.base_currency}</span>
                    <span>
                      {tracker.member_count}{" "}
                      {tracker.member_count === 1 ? "member" : "members"}
                    </span>
                  </div>

                  <h2>
                    <Link
                      href={`/dashboard/finance/${tracker.id}`}
                      tabIndex={selectMode ? -1 : undefined}
                      onClick={
                        selectMode
                          ? (event) => event.preventDefault()
                          : undefined
                      }
                    >
                      {tracker.title}
                    </Link>
                  </h2>

                  <p className="plan-card-date finance-card-total">
                    {formatMinorAmount(
                      tracker.total_spent_minor,
                      tracker.base_currency,
                    )}{" "}
                    · {tracker.expense_count}{" "}
                    {tracker.expense_count === 1 ? "expense" : "expenses"}
                  </p>

                  <div className="plan-card-badges">
                    {tracker.linked_plan && (
                      <span className="plan-status-linked">
                        Plan: {tracker.linked_plan.title}
                      </span>
                    )}
                    {tracker.linked_chapter && (
                      <span className="plan-status-linked">
                        Chapter: {tracker.linked_chapter.title}
                      </span>
                    )}
                    {!tracker.linked_plan && !tracker.linked_chapter && (
                      <span className="plan-status">Standalone tracker</span>
                    )}
                  </div>

                  {!selectMode && (
                    <div className="plan-card-actions">
                      <Link
                        className="plan-card-primary"
                        href={`/dashboard/finance/${tracker.id}`}
                      >
                        Open Tracker
                      </Link>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      ) : (
        <section className="plan-empty-state">
          <p className="plan-kicker">HIPLAH FINANCE</p>
          <h2>Track shared expenses without the spreadsheet</h2>
          <p>
            Split trips, dinners, and group celebrations in any currency, settle
            up in minimum transfers, and link directly to your Plans and
            Chapters.
          </p>
          <button
            type="button"
            className="new-chapter-toggle"
            onClick={openCreateModal}
          >
            <span aria-hidden="true">+</span>
            New Expense Tracker
          </button>
        </section>
      )}

      {selectMode && (
        <BulkActionBar
          selectedCount={selectedIds.size}
          totalCount={activeTrackers.length}
          entityLabel="expense trackers"
          busy={bulkDeleting}
          onSelectAll={() =>
            setSelectedIds(new Set(activeTrackers.map((t) => t.id)))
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
        title={`Delete ${selectedIds.size} ${
          selectedIds.size === 1 ? "expense tracker" : "expense trackers"
        }?`}
        impactSummary={`This permanently deletes ${selectedIds.size} ${
          selectedIds.size === 1 ? "expense tracker" : "expense trackers"
        } and all recorded expenses inside them.`}
        reassurance="Linked plans and photo chapters stay safe."
        confirmLabel={`Delete ${selectedIds.size} ${
          selectedIds.size === 1 ? "tracker" : "trackers"
        }`}
        deleting={bulkDeleting}
        error={bulkDeleteError}
        onCancel={() => {
          if (!bulkDeleting) setConfirmDeleteOpen(false);
        }}
        onConfirm={() => void confirmBulkDeleteTrackers()}
      />

      {createMounted && (
        <CreateExpenseTrackerModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          defaultBaseCurrency={preferredCurrency}
          defaultMemberName={displayName?.trim() || "Me"}
          availablePlans={availablePlans}
          availableChapters={availableChapters}
          initialPlanId={initialLinkPlanId}
          initialChapterId={initialLinkChapterId}
        />
      )}
    </main>
  );
}

function isUsableImageUrl(value: string) {
  return (
    value.startsWith("/") ||
    value.startsWith("https://") ||
    value.startsWith("http://")
  );
}
