"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState, type FormEvent } from "react";
import BrandMark from "@/components/BrandMark";
import QuickCurrencyConverter from "@/components/QuickCurrencyConverter";
import SaveOfflineControl from "@/components/SaveOfflineControl";
import { EXPENSE_CATEGORIES, formatMinorAmount } from "@/lib/financeMath";
import { clearCompanionScope } from "@/lib/offline/db";
import { useFinanceOffline } from "@/lib/offline/useFinanceOffline";
import {
  loadExpenseEntryModal,
  loadFinanceAiImportModal,
} from "@/lib/lazy-modals";
import type {
  ExpenseEntry,
  FinanceCompanionDetail,
} from "@/lib/finance-types";
import type { ExpenseEntryPrefill } from "@/components/ExpenseEntryModal";

const ExpenseEntryModal = dynamic(loadExpenseEntryModal, { ssr: false });
const FinanceAiImportModal = dynamic(loadFinanceAiImportModal, { ssr: false });

type CompanionTab = "expenses" | "balances";

export type FinanceCompanionClientProps = {
  financeToken: string;
  initialState:
    | { status: "inactive" }
    | { status: "locked"; title: string }
    | { status: "unlocked"; detail: FinanceCompanionDetail };
};

function loggingAsStorageKey(trackerId: string) {
  return `hiplah:finance:companion_member:${trackerId}`;
}

function readStoredMemberId(trackerId: string, memberIds: string[]): string {
  if (typeof window === "undefined") return memberIds[0] ?? "";
  try {
    const saved = window.localStorage.getItem(loggingAsStorageKey(trackerId));
    if (saved && memberIds.includes(saved)) return saved;
  } catch {
    // ignore
  }
  return memberIds[0] ?? "";
}

export default function FinanceCompanionClient({
  financeToken,
  initialState,
}: FinanceCompanionClientProps) {
  const [status, setStatus] = useState<"inactive" | "locked" | "unlocked">(
    initialState.status,
  );
  const [lockedTitle, setLockedTitle] = useState(
    initialState.status === "locked" ? initialState.title : "",
  );
  const [detail, setDetail] = useState<FinanceCompanionDetail | null>(
    initialState.status === "unlocked" ? initialState.detail : null,
  );

  // PIN unlock state
  const [pinInput, setPinInput] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");

  // Unlocked workspace state
  const [activeTab, setActiveTab] = useState<CompanionTab>("expenses");
  const [selectedDayFilter, setSelectedDayFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [memberFilter, setMemberFilter] = useState("all");
  const [loggingAsMemberId, setLoggingAsMemberId] = useState<string>(() => {
    if (initialState.status !== "unlocked") return "";
    return readStoredMemberId(
      initialState.detail.tracker.id,
      initialState.detail.members.map((m) => m.id),
    );
  });

  const [fxModalOpen, setFxModalOpen] = useState(false);
  const [aiImportOpen, setAiImportOpen] = useState(false);
  const [aiImportMounted, setAiImportMounted] = useState(false);
  const [entryModalOpen, setEntryModalOpen] = useState(false);
  const [entryModalMounted, setEntryModalMounted] = useState(false);
  const [editingEntry, setEditingEntry] = useState<ExpenseEntry | null>(null);
  const [entryPrefill, setEntryPrefill] = useState<ExpenseEntryPrefill | null>(
    null,
  );

  const [confirmDeleteEntryId, setConfirmDeleteEntryId] = useState<
    string | null
  >(null);

  const companionScopeKey = `companion:${financeToken}`;
  const companionRouteUrl = `/finance/${encodeURIComponent(financeToken)}`;

  const {
    online,
    savedAt: offlineSavedAt,
    savingOffline,
    outboxItems,
    syncingOutbox,
    mergedView,
    handleSaveOffline,
    handleRemoveOffline,
    queueOfflineExpense,
    syncNow,
  } = useFinanceOffline<FinanceCompanionDetail>({
    scopeKey: companionScopeKey,
    trackerId: detail?.tracker.id ?? financeToken,
    mode: "companion",
    routeUrl: companionRouteUrl,
    refreshUrl: `/api/finance/companion/${encodeURIComponent(financeToken)}`,
    financeToken,
    detail,
    onHydratedFromServer: (fresh) => setDetail(fresh),
    onHydratedFromOffline: (cached) => {
      setDetail(cached);
      setStatus("unlocked");
    },
    onAuthExpired: () => {
      void clearCompanionScope(companionScopeKey, companionRouteUrl);
      setDetail(null);
      setStatus("locked");
    },
  });
  const [deletingEntryId, setDeletingEntryId] = useState<string | null>(null);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);
  const [settlementError, setSettlementError] = useState("");
  const [locking, setLocking] = useState(false);

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of detail?.members ?? []) {
      map.set(m.id, m.name);
    }
    return map;
  }, [detail?.members]);

  const effectiveLoggingAsId =
    loggingAsMemberId && memberNameById.has(loggingAsMemberId)
      ? loggingAsMemberId
      : (detail?.members[0]?.id ?? "");
  const effectiveLoggingAsName =
    memberNameById.get(effectiveLoggingAsId) ?? null;

  const effectiveEntries = useMemo(
    () => mergedView?.entries ?? detail?.entries ?? [],
    [detail?.entries, mergedView?.entries],
  );

  const daySpendMap = useMemo(() => {
    const map = new Map<string, number>();
    let untagged = 0;
    for (const entry of effectiveEntries) {
      if (entry.entry_type !== "expense") continue;
      if (entry.plan_day_id) {
        map.set(
          entry.plan_day_id,
          (map.get(entry.plan_day_id) ?? 0) + entry.base_amount_minor,
        );
      } else {
        untagged += entry.base_amount_minor;
      }
    }
    return { byDay: map, untagged };
  }, [effectiveEntries]);

  const filteredEntries = useMemo(() => {
    return effectiveEntries.filter((entry) => {
      if (selectedDayFilter === "untagged" && entry.plan_day_id !== null) {
        return false;
      }
      if (
        selectedDayFilter !== "all" &&
        selectedDayFilter !== "untagged" &&
        entry.plan_day_id !== selectedDayFilter
      ) {
        return false;
      }
      if (categoryFilter !== "all" && entry.category !== categoryFilter) {
        return false;
      }
      if (memberFilter !== "all") {
        const involved =
          entry.paid_by_member_id === memberFilter ||
          entry.splits.some((s) => s.member_id === memberFilter);
        if (!involved) return false;
      }
      return true;
    });
  }, [categoryFilter, effectiveEntries, memberFilter, selectedDayFilter]);

  const filteredSpendMinor = useMemo(
    () =>
      filteredEntries.reduce(
        (sum, entry) =>
          entry.entry_type === "expense" ? sum + entry.base_amount_minor : sum,
        0,
      ),
    [filteredEntries],
  );

  function handleLoggingAsChange(memberId: string) {
    setLoggingAsMemberId(memberId);
    if (detail && typeof window !== "undefined") {
      try {
        window.localStorage.setItem(
          loggingAsStorageKey(detail.tracker.id),
          memberId,
        );
      } catch {
        // ignore
      }
    }
  }

  async function handleUnlock(event: FormEvent) {
    event.preventDefault();
    if (unlocking) return;
    setUnlocking(true);
    setUnlockError("");
    try {
      const response = await fetch(
        `/api/finance/companion/${encodeURIComponent(financeToken)}/unlock`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ pin: pinInput.trim() }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        detail?: FinanceCompanionDetail;
      };
      if (!response.ok || !payload.detail) {
        throw new Error(payload.error ?? "Unable to unlock expense tracker.");
      }
      setDetail(payload.detail);
      setLockedTitle(payload.detail.tracker.title);
      setLoggingAsMemberId(
        readStoredMemberId(
          payload.detail.tracker.id,
          payload.detail.members.map((m) => m.id),
        ),
      );
      setPinInput("");
      setStatus("unlocked");
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : "Unable to unlock expense tracker.",
      );
    } finally {
      setUnlocking(false);
    }
  }

  async function handleLock() {
    if (locking) return;
    setLocking(true);
    try {
      await clearCompanionScope(companionScopeKey, companionRouteUrl);
      await fetch(
        `/api/finance/companion/${encodeURIComponent(financeToken)}/logout`,
        { method: "POST" },
      );
    } finally {
      setLocking(false);
      setLockedTitle(detail?.tracker.title ?? lockedTitle);
      setDetail(null);
      setStatus("locked");
    }
  }

  function openNewExpenseModal(prefillData?: ExpenseEntryPrefill) {
    setEditingEntry(null);
    setEntryPrefill({
      ...prefillData,
      planDayId:
        prefillData?.planDayId !== undefined
          ? prefillData.planDayId
          : selectedDayFilter !== "all" && selectedDayFilter !== "untagged"
            ? selectedDayFilter
            : null,
    });
    setEntryModalMounted(true);
    setEntryModalOpen(true);
  }

  function openEditExpenseModal(entry: ExpenseEntry) {
    setEditingEntry(entry);
    setEntryPrefill(null);
    setEntryModalMounted(true);
    setEntryModalOpen(true);
  }

  async function handleDeleteEntry(entryId: string) {
    if (deletingEntryId || !detail) return;
    setDeletingEntryId(entryId);
    try {
      const response = await fetch(
        `/api/finance/companion/${encodeURIComponent(financeToken)}/entries/${entryId}`,
        { method: "DELETE" },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        balances?: FinanceCompanionDetail["balances"];
        settlements?: FinanceCompanionDetail["settlements"];
        total_spent_minor?: number;
      };
      if (!response.ok) {
        if (response.status === 401 || response.status === 404) {
          setStatus("locked");
          setDetail(null);
        }
        return;
      }
      setDetail((current) =>
        current
          ? {
              ...current,
              entries: current.entries.filter((e) => e.id !== entryId),
              balances: payload.balances ?? current.balances,
              settlements: payload.settlements ?? current.settlements,
              total_spent_minor:
                payload.total_spent_minor ?? current.total_spent_minor,
            }
          : current,
      );
      setConfirmDeleteEntryId(null);
    } finally {
      setDeletingEntryId(null);
    }
  }

  async function handleRecordSettlement(
    fromMemberId: string,
    toMemberId: string,
    amountMinor: number,
  ) {
    if (settlingKey || !detail) return;
    const key = `${fromMemberId}:${toMemberId}:${amountMinor}`;
    setSettlingKey(key);
    setSettlementError("");
    const fromName = memberNameById.get(fromMemberId) ?? "Member";
    const toName = memberNameById.get(toMemberId) ?? "Member";

    try {
      const response = await fetch(
        `/api/finance/companion/${encodeURIComponent(financeToken)}/entries`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            entry_type: "settlement",
            title: `${fromName} settled with ${toName}`,
            category: "Settlement",
            amount_minor: amountMinor,
            currency: detail.tracker.base_currency,
            fx_rate: 1,
            paid_by_member_id: fromMemberId,
            split_type: "settlement",
            receiver_member_id: toMemberId,
            expense_date: new Date().toISOString().slice(0, 10),
            added_by: effectiveLoggingAsName,
          }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        entry?: ExpenseEntry | null;
        balances?: FinanceCompanionDetail["balances"];
        settlements?: FinanceCompanionDetail["settlements"];
        total_spent_minor?: number;
      };
      if (!response.ok) {
        if (response.status === 401 || response.status === 404) {
          setStatus("locked");
          setDetail(null);
          return;
        }
        throw new Error(payload.error ?? "Unable to record settlement.");
      }
      setDetail((current) =>
        current
          ? {
              ...current,
              entries: payload.entry
                ? [payload.entry, ...current.entries]
                : current.entries,
              balances: payload.balances ?? current.balances,
              settlements: payload.settlements ?? current.settlements,
              total_spent_minor:
                payload.total_spent_minor ?? current.total_spent_minor,
            }
          : current,
      );
    } catch (err) {
      setSettlementError(
        err instanceof Error ? err.message : "Unable to record settlement.",
      );
    } finally {
      setSettlingKey(null);
    }
  }

  const companionApiBase = `/api/finance/companion/${encodeURIComponent(financeToken)}/entries`;

  return (
    <main className="plan-shell finance-shell">
      <header className="dashboard-header plan-dashboard-header">
        <Link className="auth-brand" href="/" aria-label="hiplah home">
          <BrandMark />
          <span>hiplah</span>
        </Link>
        {status === "unlocked" && (
          <div className="finance-companion-header-right">
            <span className="finance-meta-pill">Companion access</span>
            <button
              type="button"
              className="finance-text-btn"
              disabled={locking}
              onClick={() => void handleLock()}
            >
              {locking ? "Locking..." : "Lock"}
            </button>
          </div>
        )}
      </header>

      {status === "inactive" && (
        <section className="finance-companion-gate">
          <div className="finance-companion-gate-card">
            <p className="plan-kicker">HIPLAH FINANCE</p>
            <h1>Link not active</h1>
            <p className="finance-field-hint">
              This expense tracker link is not active. Ask the organizer for an
              updated link.
            </p>
          </div>
        </section>
      )}

      {status === "locked" && (
        <section className="finance-companion-gate">
          <form
            className="finance-companion-gate-card"
            onSubmit={handleUnlock}
          >
            <p className="plan-kicker">SHARED EXPENSE TRACKER</p>
            <h1>{lockedTitle || "Expense Tracker"}</h1>
            <p className="finance-field-hint">
              Enter the 4 to 8 digit PIN from the organizer to view and log
              shared expenses.
            </p>

            <div className="finance-form-field">
              <label className="finance-field-label" htmlFor="companion-pin">
                Access PIN
              </label>
              <input
                id="companion-pin"
                className="finance-input finance-pin-input"
                type="password"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="one-time-code"
                maxLength={8}
                value={pinInput}
                onChange={(event) =>
                  setPinInput(event.target.value.replace(/\D/g, "").slice(0, 8))
                }
                placeholder="4-8 digits"
                autoFocus
                required
              />
            </div>

            {unlockError && (
              <p className="finance-form-error" role="alert">
                {unlockError}
              </p>
            )}

            <button
              type="submit"
              className="finance-primary-btn finance-full-width-btn"
              disabled={unlocking || pinInput.length < 4}
            >
              {unlocking ? "Unlocking..." : "Unlock Expense Tracker"}
            </button>
          </form>
        </section>
      )}

      {status === "unlocked" && detail && (
        <div className="plan-option-c finance-workspace">
          <section className="plan-option-c-hero finance-hero">
            <div className="finance-hero-copy">
              <p className="plan-kicker">SHARED EXPENSE TRACKER</p>
              <h1>{detail.tracker.title}</h1>
              <div className="finance-hero-pills">
                <span className="finance-meta-pill">
                  Base: {detail.tracker.base_currency}
                </span>
                <span className="finance-meta-pill">
                  {detail.members.length}{" "}
                  {detail.members.length === 1 ? "member" : "members"}
                </span>
              </div>
            </div>

            <div className="finance-hero-actions">
              <button
                type="button"
                className="finance-secondary-btn"
                onClick={() => setFxModalOpen(true)}
              >
                FX
              </button>
              <button
                type="button"
                className="finance-secondary-btn"
                onMouseEnter={() => void loadFinanceAiImportModal()}
                onFocus={() => void loadFinanceAiImportModal()}
                onClick={() => {
                  setAiImportMounted(true);
                  setAiImportOpen(true);
                }}
              >
                Import AI
              </button>
              <button
                type="button"
                className="finance-primary-btn"
                onMouseEnter={() => void loadExpenseEntryModal()}
                onFocus={() => void loadExpenseEntryModal()}
                onClick={() => openNewExpenseModal()}
              >
                + Add Expense
              </button>
              <SaveOfflineControl
                savedAt={offlineSavedAt}
                online={online}
                saving={savingOffline}
                onSave={handleSaveOffline}
                onRemove={handleRemoveOffline}
              />
            </div>
          </section>

          {(!online || outboxItems.length > 0) && (
            <div className="offline-status-banner" role="status">
              <div className="offline-status-banner-copy">
                {!online ? (
                  <span>
                    Offline mode
                    {offlineSavedAt
                      ? ` · Saved ${new Date(offlineSavedAt).toLocaleTimeString(
                          [],
                          { hour: "2-digit", minute: "2-digit" },
                        )}`
                      : ""}
                    {" · "}New expenses will sync when online
                  </span>
                ) : (
                  <span>
                    {outboxItems.length}{" "}
                    {outboxItems.length === 1
                      ? "expense waiting to sync"
                      : "expenses waiting to sync"}
                  </span>
                )}
              </div>
              {online && outboxItems.length > 0 && (
                <button
                  type="button"
                  className="plan-secondary-button vault-small-btn"
                  disabled={syncingOutbox}
                  onClick={() => void syncNow()}
                >
                  {syncingOutbox ? "Syncing..." : "Sync now"}
                </button>
              )}
            </div>
          )}

          {detail.members.length > 0 && (
            <div className="finance-logging-as-bar">
              <label htmlFor="companion-logging-as">Logging as</label>
              <select
                id="companion-logging-as"
                className="finance-select finance-logging-as-select"
                value={effectiveLoggingAsId}
                onChange={(event) => handleLoggingAsChange(event.target.value)}
              >
                {detail.members.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          <nav
            className="finance-tab-bar"
            role="tablist"
            aria-label="Expense tracker views"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "expenses"}
              className={activeTab === "expenses" ? "is-active" : ""}
              onClick={() => setActiveTab("expenses")}
            >
              Expenses
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "balances"}
              className={activeTab === "balances" ? "is-active" : ""}
              onClick={() => setActiveTab("balances")}
            >
              Balances
            </button>
          </nav>

          {activeTab === "expenses" && (
            <section className="finance-tab-panel" aria-label="Expenses">
              {detail.plan_days.length > 0 && (
                <nav
                  className="plan-option-c-switcher finance-day-switcher"
                  aria-label="Filter by plan day"
                >
                  <button
                    type="button"
                    className={selectedDayFilter === "all" ? "is-active" : ""}
                    onClick={() => setSelectedDayFilter("all")}
                  >
                    <span>All Days</span>
                    <small>
                      {formatMinorAmount(
                        detail.total_spent_minor,
                        detail.tracker.base_currency,
                      )}
                    </small>
                  </button>
                  {detail.plan_days.map((day) => (
                    <button
                      type="button"
                      key={day.id}
                      className={
                        selectedDayFilter === day.id ? "is-active" : ""
                      }
                      onClick={() => setSelectedDayFilter(day.id)}
                    >
                      <span>Day {day.day_number}</span>
                      <small>
                        {formatMinorAmount(
                          daySpendMap.byDay.get(day.id) ?? 0,
                          detail.tracker.base_currency,
                        )}
                      </small>
                    </button>
                  ))}
                  <button
                    type="button"
                    className={
                      selectedDayFilter === "untagged" ? "is-active" : ""
                    }
                    onClick={() => setSelectedDayFilter("untagged")}
                  >
                    <span>Untagged</span>
                    <small>
                      {formatMinorAmount(
                        daySpendMap.untagged,
                        detail.tracker.base_currency,
                      )}
                    </small>
                  </button>
                </nav>
              )}

              <div className="finance-summary-bar">
                <div className="finance-summary-stat">
                  <strong>
                    {formatMinorAmount(
                      filteredSpendMinor,
                      detail.tracker.base_currency,
                    )}
                  </strong>
                  <span>
                    Total spent · {filteredEntries.length}{" "}
                    {filteredEntries.length === 1 ? "entry" : "entries"}
                  </span>
                </div>

                <div className="finance-filter-controls">
                  <select
                    className="finance-select finance-filter-select"
                    aria-label="Filter by category"
                    value={categoryFilter}
                    onChange={(event) => setCategoryFilter(event.target.value)}
                  >
                    <option value="all">All categories</option>
                    {EXPENSE_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>

                  <select
                    className="finance-select finance-filter-select"
                    aria-label="Filter by member"
                    value={memberFilter}
                    onChange={(event) => setMemberFilter(event.target.value)}
                  >
                    <option value="all">All members</option>
                    {detail.members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {filteredEntries.length > 0 ? (
                <div className="finance-entry-list">
                  {filteredEntries.map((entry) => {
                    const payerName =
                      memberNameById.get(entry.paid_by_member_id) ?? "Member";
                    const splitSummary = formatCompanionSplitSummary(
                      entry,
                      memberNameById,
                    );
                    const isConfirming = confirmDeleteEntryId === entry.id;
                    const showForeign =
                      entry.currency !== detail.tracker.base_currency;

                    return (
                      <article
                        key={entry.id}
                        className={`finance-entry-row ${
                          entry.entry_type === "settlement"
                            ? "is-settlement"
                            : ""
                        }`}
                      >
                        <div className="finance-entry-main">
                          <div className="finance-entry-top">
                            <span className="finance-category-pill">
                              {entry.category}
                            </span>
                            {entry.expense_date && (
                              <span className="finance-entry-date">
                                {entry.expense_date}
                              </span>
                            )}
                            {entry.added_by && (
                              <span className="finance-entry-date">
                                Added by {entry.added_by}
                              </span>
                            )}
                          </div>
                          <h3>{entry.title}</h3>
                          <p className="finance-entry-meta">
                            Paid by <strong>{payerName}</strong> ·{" "}
                            {splitSummary}
                          </p>
                          {entry.notes && (
                            <p className="finance-entry-notes">{entry.notes}</p>
                          )}
                        </div>

                        <div className="finance-entry-right">
                          <div className="finance-entry-amounts">
                            <strong>
                              {formatMinorAmount(
                                entry.base_amount_minor,
                                detail.tracker.base_currency,
                              )}
                            </strong>
                            {showForeign && (
                              <small>
                                {formatMinorAmount(
                                  entry.amount_minor,
                                  entry.currency,
                                )}
                              </small>
                            )}
                          </div>

                          <div className="finance-entry-actions">
                            {!isConfirming ? (
                              <>
                                <button
                                  type="button"
                                  className="finance-text-btn"
                                  onClick={() => openEditExpenseModal(entry)}
                                >
                                  Edit
                                </button>
                                <button
                                  type="button"
                                  className="finance-text-btn is-danger"
                                  onClick={() =>
                                    setConfirmDeleteEntryId(entry.id)
                                  }
                                >
                                  Delete
                                </button>
                              </>
                            ) : (
                              <div className="finance-inline-confirm">
                                <button
                                  type="button"
                                  className="finance-danger-btn-sm"
                                  disabled={deletingEntryId === entry.id}
                                  onClick={() =>
                                    void handleDeleteEntry(entry.id)
                                  }
                                >
                                  {deletingEntryId === entry.id
                                    ? "Deleting..."
                                    : "Confirm"}
                                </button>
                                <button
                                  type="button"
                                  className="finance-text-btn"
                                  disabled={deletingEntryId === entry.id}
                                  onClick={() => setConfirmDeleteEntryId(null)}
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="finance-empty-box">
                  <p>No expenses recorded for this view yet.</p>
                  <div className="finance-empty-actions">
                    <button
                      type="button"
                      className="finance-primary-btn"
                      onClick={() => openNewExpenseModal()}
                    >
                      + Add Expense
                    </button>
                    <button
                      type="button"
                      className="finance-secondary-btn"
                      onMouseEnter={() => void loadFinanceAiImportModal()}
                      onFocus={() => void loadFinanceAiImportModal()}
                      onClick={() => {
                        setAiImportMounted(true);
                        setAiImportOpen(true);
                      }}
                    >
                      Import from AI
                    </button>
                  </div>
                </div>
              )}
            </section>
          )}

          {activeTab === "balances" && (
            <section className="finance-tab-panel" aria-label="Balances">
              <div className="finance-balances-grid">
                <div className="finance-panel-card">
                  <p className="plan-kicker">NET BALANCES</p>
                  <h2>Member Standings</h2>
                  <div className="finance-balance-list">
                    {detail.balances.map((item) => {
                      const name =
                        memberNameById.get(item.memberId) ?? "Member";
                      const statusClass =
                        item.netMinor > 0
                          ? "is-owed"
                          : item.netMinor < 0
                            ? "is-owes"
                            : "is-settled";
                      const statusLabel =
                        item.netMinor > 0
                          ? "is owed"
                          : item.netMinor < 0
                            ? "owes"
                            : "settled";
                      return (
                        <div key={item.memberId} className="finance-balance-row">
                          <div>
                            <strong>{name}</strong>
                            <small>
                              Paid{" "}
                              {formatMinorAmount(
                                item.paidMinor,
                                detail.tracker.base_currency,
                              )}{" "}
                              · Share{" "}
                              {formatMinorAmount(
                                item.owedMinor,
                                detail.tracker.base_currency,
                              )}
                            </small>
                          </div>
                          <div className={`finance-balance-net ${statusClass}`}>
                            <span>{statusLabel}</span>
                            <strong>
                              {formatMinorAmount(
                                Math.abs(item.netMinor),
                                detail.tracker.base_currency,
                              )}
                            </strong>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="finance-panel-card">
                  <p className="plan-kicker">SETTLE UP</p>
                  <h2>Suggested Settlements</h2>
                  {settlementError && (
                    <p className="finance-form-error" role="alert">
                      {settlementError}
                    </p>
                  )}
                  {detail.settlements.length > 0 ? (
                    <div className="finance-settlement-list">
                      {detail.settlements.map((s) => {
                        const fromName =
                          memberNameById.get(s.fromMemberId) ?? "Member";
                        const toName =
                          memberNameById.get(s.toMemberId) ?? "Member";
                        const key = `${s.fromMemberId}:${s.toMemberId}:${s.amountMinor}`;
                        return (
                          <div key={key} className="finance-settlement-row">
                            <div className="finance-settlement-copy">
                              <span>
                                <strong>{fromName}</strong> pays{" "}
                                <strong>{toName}</strong>
                              </span>
                              <strong className="finance-settlement-amount">
                                {formatMinorAmount(
                                  s.amountMinor,
                                  detail.tracker.base_currency,
                                )}
                              </strong>
                            </div>
                            <button
                              type="button"
                              className="finance-accent-btn-sm"
                              disabled={settlingKey !== null}
                              onClick={() =>
                                void handleRecordSettlement(
                                  s.fromMemberId,
                                  s.toMemberId,
                                  s.amountMinor,
                                )
                              }
                            >
                              {settlingKey === key
                                ? "Recording..."
                                : "Record settlement"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="finance-settled-note">
                      Everyone is settled up. No transfers needed.
                    </p>
                  )}
                </div>
              </div>
            </section>
          )}
        </div>
      )}

      {fxModalOpen && detail && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="companion-fx-modal-title"
          onClick={(event) => {
            if (event.target === event.currentTarget) setFxModalOpen(false);
          }}
        >
          <div className="finance-modal">
            <div className="finance-modal-header">
              <div>
                <p className="plan-kicker">QUICK FX</p>
                <h2 id="companion-fx-modal-title">Currency Converter</h2>
              </div>
              <button
                type="button"
                className="finance-modal-close"
                aria-label="Close converter"
                onClick={() => setFxModalOpen(false)}
              >
                ×
              </button>
            </div>
            <div className="finance-modal-body">
              <QuickCurrencyConverter
                baseCurrency={detail.tracker.base_currency}
                customRates={detail.tracker.fx_rates}
                onUseInExpense={(data) => {
                  setFxModalOpen(false);
                  openNewExpenseModal({
                    amount: data.amount,
                    currency: data.currency,
                    fxRate: data.fxRate,
                  });
                }}
              />
            </div>
          </div>
        </div>
      )}

      {aiImportMounted && aiImportOpen && detail && (
        <FinanceAiImportModal
          open={aiImportOpen}
          onClose={() => setAiImportOpen(false)}
          trackerId={detail.tracker.id}
          baseCurrency={detail.tracker.base_currency}
          customRates={detail.tracker.fx_rates}
          members={detail.members}
          planDays={detail.plan_days}
          existingEntries={detail.entries}
          importEndpoint={`/api/finance/companion/${encodeURIComponent(financeToken)}/import`}
          defaultPaidByMemberId={effectiveLoggingAsId}
          addedBy={effectiveLoggingAsName}
          onUnauthorized={() => {
            setStatus("locked");
            setDetail(null);
          }}
          onImported={({
            entries,
            balances,
            settlements,
            total_spent_minor,
          }) => {
            setDetail((current) =>
              current
                ? {
                    ...current,
                    entries,
                    balances,
                    settlements,
                    total_spent_minor,
                  }
                : current,
            );
          }}
        />
      )}

      {entryModalMounted && entryModalOpen && detail && (
        <ExpenseEntryModal
          key={editingEntry?.id ?? `comp-new-${entryPrefill?.currency ?? "base"}`}
          open={entryModalOpen}
          onClose={() => setEntryModalOpen(false)}
          trackerId={detail.tracker.id}
          baseCurrency={detail.tracker.base_currency}
          customRates={detail.tracker.fx_rates}
          members={detail.members}
          planDays={detail.plan_days}
          editingEntry={editingEntry}
          prefill={entryPrefill}
          apiBasePath={companionApiBase}
          defaultPaidByMemberId={effectiveLoggingAsId}
          addedBy={effectiveLoggingAsName}
          onSaved={({
            entry,
            balances,
            settlements,
            total_spent_minor,
            isEdit,
          }) => {
            setDetail((current) => {
              if (!current) return current;
              let nextEntries = current.entries;
              if (entry) {
                nextEntries = isEdit
                  ? current.entries.map((e) => (e.id === entry.id ? entry : e))
                  : [entry, ...current.entries];
              }
              return {
                ...current,
                entries: nextEntries,
                balances,
                settlements,
                total_spent_minor,
              };
            });
          }}
          onQueueOffline={queueOfflineExpense}
        />
      )}
    </main>
  );
}

function formatCompanionSplitSummary(
  entry: ExpenseEntry,
  memberNameById: Map<string, string>,
): string {
  if (entry.entry_type === "settlement") {
    const receiverId = entry.splits[0]?.member_id;
    const receiverName = receiverId
      ? (memberNameById.get(receiverId) ?? "Member")
      : "Member";
    return `Settlement to ${receiverName}`;
  }
  if (entry.split_type === "equal") {
    const count = entry.splits.length;
    return count === 1
      ? `For ${memberNameById.get(entry.splits[0].member_id) ?? "1 member"}`
      : `Split ${count} ways`;
  }
  if (entry.split_type === "exact") {
    return `Exact split (${entry.splits.length})`;
  }
  return `Share split (${entry.splits.length})`;
}
