"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import BrandMark from "@/components/BrandMark";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import QuickCurrencyConverter from "@/components/QuickCurrencyConverter";
import {
  formatMinorAmount,
  SUPPORTED_CURRENCIES,
} from "@/lib/financeMath";
import {
  saveCurrencyPreferences,
} from "@/lib/financeClientRates";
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
  displayName,
  username,
  avatarUrl,
  email,
}: FinanceHubProps) {
  const [preferredCurrency, setPreferredCurrency] = useState(
    initialPreferredCurrency || "USD",
  );
  const [converterOpen, setConverterOpen] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [createMounted, setCreateMounted] = useState(false);
  const [failedCovers, setFailedCovers] = useState<Set<string>>(
    () => new Set(),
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

  return (
    <main className="plan-shell finance-shell">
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
            {initialTrackers.length}{" "}
            {initialTrackers.length === 1 ? "tracker" : "trackers"}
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

      {initialTrackers.length > 0 ? (
        <section className="plan-card-grid" aria-label="Expense trackers">
          {initialTrackers.map((tracker) => (
            <article className="plan-card" key={tracker.id}>
              <Link
                className="plan-card-cover"
                href={`/dashboard/finance/${tracker.id}`}
                aria-label={`Open ${tracker.title}`}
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
                  <Link href={`/dashboard/finance/${tracker.id}`}>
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

                <div className="plan-card-actions">
                  <Link
                    className="plan-card-primary"
                    href={`/dashboard/finance/${tracker.id}`}
                  >
                    Open Tracker
                  </Link>
                </div>
              </div>
            </article>
          ))}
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

      {createMounted && (
        <CreateExpenseTrackerModal
          open={createOpen}
          onClose={() => setCreateOpen(false)}
          defaultBaseCurrency={preferredCurrency}
          defaultMemberName={displayName?.trim() || "Me"}
          availablePlans={availablePlans}
          availableChapters={availableChapters}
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
