"use client";

import { useMemo, useState } from "react";
import QuickCurrencyConverter from "@/components/QuickCurrencyConverter";
import UnifiedWorkspaceHeader from "@/components/UnifiedWorkspaceHeader";
import { DEMO_FINANCE_DETAIL, DEMO_FX_RATES } from "@/lib/demoSamples";
import {
  calculateEqualSplits,
  computeBalancesAndSettlements,
  convertMinorAmount,
  formatMinorAmount,
} from "@/lib/financeMath";
import type { ExpenseEntry } from "@/lib/finance-types";

type FinanceTab = "expenses" | "balances" | "settlements";

const SAMPLE_QUICK_EXPENSES: {
  title: string;
  category: string;
  amountAudMinor: number;
  paidBy: string;
}[] = [
  {
    title: "Degraves Street Espresso Round",
    category: "Food",
    amountAudMinor: 2800,
    paidBy: "demo-m-sam",
  },
  {
    title: "Myki Tram Card Top-Up",
    category: "Transport",
    amountAudMinor: 2400,
    paidBy: "demo-m-ben",
  },
  {
    title: "Carlton Gelato Stop",
    category: "Food",
    amountAudMinor: 3200,
    paidBy: "demo-m-maya",
  },
];

export default function DemoFinanceClient() {
  const [entries, setEntries] = useState<ExpenseEntry[]>(
    DEMO_FINANCE_DETAIL.entries,
  );
  const [activeTab, setActiveTab] = useState<FinanceTab>("expenses");
  const [showFx, setShowFx] = useState(true);
  const [sampleAddIdx, setSampleAddIdx] = useState(0);
  const [baseCurrency, setBaseCurrency] = useState(
    DEMO_FINANCE_DETAIL.tracker.base_currency,
  );

  const members = DEMO_FINANCE_DETAIL.members;
  const memberNameById = useMemo(
    () => new Map(members.map((m) => [m.id, m.name])),
    [members],
  );

  const calc = useMemo(
    () =>
      computeBalancesAndSettlements(
        members.map((m) => m.id),
        entries,
      ),
    [entries, members],
  );

  function handleAddSampleExpense() {
    const preset =
      SAMPLE_QUICK_EXPENSES[sampleAddIdx % SAMPLE_QUICK_EXPENSES.length];
    const fxRate = DEMO_FINANCE_DETAIL.tracker.fx_rates.AUD ?? 0.87;
    const baseMinor = convertMinorAmount(
      preset.amountAudMinor,
      "AUD",
      DEMO_FINANCE_DETAIL.tracker.base_currency,
      fxRate,
    );
    const splitResult = calculateEqualSplits(
      preset.amountAudMinor,
      baseMinor,
      members.map((m) => m.id),
    );
    if ("error" in splitResult) return;
    const id = `demo-local-${Date.now()}`;
    const newEntry: ExpenseEntry = {
      id,
      tracker_id: DEMO_FINANCE_DETAIL.tracker.id,
      client_tx_id: id,
      entry_type: "expense",
      plan_day_id: "demo-day-3",
      title: `${preset.title} (Demo)`,
      category: preset.category,
      amount_minor: preset.amountAudMinor,
      currency: "AUD",
      fx_rate: fxRate,
      base_amount_minor: baseMinor,
      paid_by_member_id: preset.paidBy,
      split_type: "equal",
      expense_date: "2026-11-14",
      notes: "Added locally in sample preview",
      added_by: memberNameById.get(preset.paidBy) ?? "Demo",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      splits: splitResult.splits.map((s, idx) => ({
        id: `${id}-s-${idx}`,
        entry_id: id,
        member_id: s.memberId,
        share_value: s.shareValue,
        amount_minor: s.amountMinor,
        base_amount_minor: s.baseAmountMinor,
      })),
    };
    setEntries((prev) => [newEntry, ...prev]);
    setSampleAddIdx((n) => n + 1);
  }

  const trackerCurrency = DEMO_FINANCE_DETAIL.tracker.base_currency;

  return (
    <main className="plan-shell finance-shell">
      <UnifiedWorkspaceHeader
        mode="sample"
        activeModule="finance"
        title={DEMO_FINANCE_DETAIL.tracker.title}
        country="Australia"
        startDate="2026-11-12"
        endDate="2026-11-14"
        category="Trip"
        defaultBaseCurrency={trackerCurrency}
      />

      {showFx && (
        <section
          className="finance-converter-section finance-converter-top"
          aria-label="Quick currency converter"
        >
          <div className="finance-converter-top-head">
            <div className="finance-converter-top-title">
              <span className="plan-kicker">QUICK FX · SAMPLE RATES</span>
              <strong>Currency Converter</strong>
            </div>
            <button
              type="button"
              className="finance-text-btn"
              onClick={() => setShowFx(false)}
            >
              Hide
            </button>
          </div>
          <QuickCurrencyConverter
            baseCurrency={baseCurrency}
            initialForeignCurrency="AUD"
            demoRates={DEMO_FX_RATES}
            onBaseCurrencyChange={setBaseCurrency}
            compact
          />
        </section>
      )}

      <div className="plan-option-c finance-workspace">
        <section className="finance-subbar">
          <div className="finance-hero-pills">
            <span className="finance-meta-pill">Base: {trackerCurrency}</span>
            <span className="finance-meta-pill">
              {members.length} {members.length === 1 ? "member" : "members"}
            </span>
            <span className="finance-meta-pill">
              Total {formatMinorAmount(calc.totalSpentMinor, trackerCurrency)}
            </span>
          </div>

          <div className="finance-hero-actions">
            <button
              type="button"
              className={`finance-secondary-btn ${showFx ? "is-active" : ""}`}
              aria-expanded={showFx}
              onClick={() => setShowFx((v) => !v)}
            >
              FX
            </button>
            <button
              type="button"
              className="finance-primary-btn"
              onClick={handleAddSampleExpense}
            >
              + Add Expense
            </button>
          </div>
        </section>

        <div
          className="finance-tab-bar"
          role="tablist"
          aria-label="Expense tracker views"
        >
          {(
            [
              ["expenses", `Expenses (${entries.length})`],
              ["balances", "Balances"],
              ["settlements", `Settlements (${calc.settlements.length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={activeTab === key}
              className={`finance-tab-btn ${activeTab === key ? "is-active" : ""}`}
              onClick={() => setActiveTab(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {activeTab === "expenses" && (
          <div className="demo-finance-list">
            {entries.map((entry) => {
              const payerName =
                memberNameById.get(entry.paid_by_member_id) ?? "Member";
              return (
                <article key={entry.id} className="demo-finance-row">
                  <div className="demo-finance-row-main">
                    <div className="demo-finance-row-top">
                      <strong>{entry.title}</strong>
                      <span className="vault-badge vault-badge-category">
                        {entry.category}
                      </span>
                    </div>
                    <p className="demo-finance-row-sub">
                      Paid by {payerName} · {entry.expense_date} · Split equally
                      among {entry.splits.length}
                      {entry.notes ? ` · ${entry.notes}` : ""}
                    </p>
                  </div>
                  <div className="demo-finance-row-amounts">
                    <strong>
                      {formatMinorAmount(entry.amount_minor, entry.currency)}
                    </strong>
                    {entry.currency !== trackerCurrency && (
                      <span>
                        ≈{" "}
                        {formatMinorAmount(
                          entry.base_amount_minor,
                          trackerCurrency,
                        )}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {activeTab === "balances" && (
          <div className="demo-finance-grid">
            {calc.balances.map((b) => {
              const name = memberNameById.get(b.memberId) ?? "Member";
              const positive = b.netMinor > 0;
              const negative = b.netMinor < 0;
              return (
                <article key={b.memberId} className="demo-finance-card">
                  <h2>{name}</h2>
                  <p className="demo-finance-card-sub">
                    Paid {formatMinorAmount(b.paidMinor, trackerCurrency)} ·
                    Share {formatMinorAmount(b.owedMinor, trackerCurrency)}
                  </p>
                  <p
                    className={`demo-finance-net ${
                      positive ? "is-pos" : negative ? "is-neg" : ""
                    }`}
                  >
                    {positive
                      ? `Gets back ${formatMinorAmount(b.netMinor, trackerCurrency)}`
                      : negative
                        ? `Owes ${formatMinorAmount(Math.abs(b.netMinor), trackerCurrency)}`
                        : "Settled"}
                  </p>
                </article>
              );
            })}
          </div>
        )}

        {activeTab === "settlements" && (
          <div className="demo-finance-list">
            {calc.settlements.length === 0 ? (
              <p className="vault-hint">Everyone is settled up.</p>
            ) : (
              calc.settlements.map((s, idx) => (
                <article
                  key={`${s.fromMemberId}-${s.toMemberId}-${idx}`}
                  className="demo-finance-row"
                >
                  <div className="demo-finance-row-main">
                    <strong>
                      {memberNameById.get(s.fromMemberId) ?? "Member"} pays{" "}
                      {memberNameById.get(s.toMemberId) ?? "Member"}
                    </strong>
                    <p className="demo-finance-row-sub">
                      Simplified minimum-transfer settlement
                    </p>
                  </div>
                  <div className="demo-finance-row-amounts">
                    <strong>
                      {formatMinorAmount(s.amountMinor, trackerCurrency)}
                    </strong>
                  </div>
                </article>
              ))
            )}
          </div>
        )}
      </div>
    </main>
  );
}
