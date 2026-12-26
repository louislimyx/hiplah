"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { createSafeUuid } from "@/lib/offline/fetchUtils";
import {
  calculateEqualSplits,
  calculateExactSplits,
  calculateSettlementSplits,
  calculateShareSplits,
  convertMinorAmount,
  deriveCrossRate,
  EXPENSE_CATEGORIES,
  formatFxRateDisplay,
  formatMinorAmount,
  getCurrencyDecimals,
  majorToMinor,
  minorToMajor,
  SUPPORTED_CURRENCIES,
  type ComputedSplit,
} from "@/lib/financeMath";
import {
  fetchLiveFxRates,
  readCachedFxRates,
  readStoredQuickForeignCurrency,
  saveCurrencyPreferences,
} from "@/lib/financeClientRates";
import type {
  ExpenseEntry,
  ExpenseTrackerMember,
  FinancePlanDaySummary,
  FxRatesResponse,
} from "@/lib/finance-types";
import type { MemberBalance, SuggestedSettlement } from "@/lib/financeMath";

export type ExpenseEntryPrefill = {
  amount?: string;
  currency?: string;
  fxRate?: number;
  planDayId?: string | null;
};

export type ExpenseEntryModalProps = {
  open: boolean;
  onClose: () => void;
  trackerId: string;
  baseCurrency: string;
  customRates: Record<string, number>;
  members: ExpenseTrackerMember[];
  planDays: FinancePlanDaySummary[];
  initialForeignCurrency?: string | null;
  editingEntry?: ExpenseEntry | null;
  prefill?: ExpenseEntryPrefill | null;
  apiBasePath?: string;
  defaultPaidByMemberId?: string;
  addedBy?: string | null;
  onSaved: (result: {
    entry: ExpenseEntry | null;
    balances: MemberBalance[];
    settlements: SuggestedSettlement[];
    total_spent_minor: number;
    isEdit: boolean;
  }) => void;
  onQueueOffline?: (queued: {
    clientTxId: string;
    endpointUrl: string;
    body: Record<string, unknown>;
    optimisticEntry: ExpenseEntry;
  }) => Promise<void>;
};

const EXPENSE_ONLY_CATEGORIES = EXPENSE_CATEGORIES.filter(
  (c) => c !== "Settlement",
);

function createClientTxId(): string {
  return createSafeUuid();
}

export default function ExpenseEntryModal({
  open,
  onClose,
  trackerId,
  baseCurrency,
  customRates,
  members,
  planDays,
  initialForeignCurrency,
  editingEntry,
  prefill,
  apiBasePath,
  defaultPaidByMemberId,
  addedBy,
  onSaved,
  onQueueOffline,
}: ExpenseEntryModalProps) {
  const isSettlement = editingEntry?.entry_type === "settlement";
  const defaultCurrency = useMemo(() => {
    if (editingEntry) return editingEntry.currency;
    if (prefill?.currency) return prefill.currency;
    const sticky =
      initialForeignCurrency || readStoredQuickForeignCurrency(null);
    return sticky || baseCurrency;
  }, [baseCurrency, editingEntry, initialForeignCurrency, prefill?.currency]);

  const [title, setTitle] = useState(editingEntry?.title ?? "");
  const [category, setCategory] = useState(
    editingEntry?.category ?? "Food",
  );
  const [currency, setCurrency] = useState(defaultCurrency);
  const [amountInput, setAmountInput] = useState(() => {
    if (editingEntry) {
      const decimals = getCurrencyDecimals(editingEntry.currency);
      return minorToMajor(editingEntry.amount_minor, editingEntry.currency).toFixed(
        decimals,
      );
    }
    return prefill?.amount ?? "";
  });
  const [customRateInput, setCustomRateInput] = useState(() => {
    if (editingEntry && editingEntry.currency !== baseCurrency) {
      return String(editingEntry.fx_rate);
    }
    if (prefill?.fxRate && prefill.currency && prefill.currency !== baseCurrency) {
      return String(prefill.fxRate);
    }
    return "";
  });
  const [showRateOverride, setShowRateOverride] = useState(false);
  const [paidByMemberId, setPaidByMemberId] = useState(
    editingEntry?.paid_by_member_id ??
      defaultPaidByMemberId ??
      members[0]?.id ??
      "",
  );
  const [receiverMemberId, setReceiverMemberId] = useState(() => {
    if (editingEntry?.entry_type === "settlement") {
      return editingEntry.splits[0]?.member_id ?? members[1]?.id ?? "";
    }
    return members[1]?.id ?? "";
  });
  const [splitType, setSplitType] = useState<"equal" | "exact" | "shares">(
    editingEntry &&
      editingEntry.split_type !== "settlement"
      ? editingEntry.split_type
      : "equal",
  );
  const [equalMemberIds, setEqualMemberIds] = useState<string[]>(() => {
    if (editingEntry && editingEntry.split_type === "equal") {
      return editingEntry.splits.map((s) => s.member_id);
    }
    return members.map((m) => m.id);
  });
  const [exactValues, setExactValues] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (editingEntry && editingEntry.split_type === "exact") {
      const decimals = getCurrencyDecimals(editingEntry.currency);
      for (const s of editingEntry.splits) {
        map[s.member_id] = minorToMajor(
          s.amount_minor,
          editingEntry.currency,
        ).toFixed(decimals);
      }
    }
    return map;
  });
  const [shareValues, setShareValues] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const m of members) {
      map[m.id] = "1";
    }
    if (editingEntry && editingEntry.split_type === "shares") {
      for (const m of members) map[m.id] = "0";
      for (const s of editingEntry.splits) {
        map[s.member_id] = String(s.share_value ?? 1);
      }
    }
    return map;
  });
  const [planDayId, setPlanDayId] = useState(
    editingEntry?.plan_day_id ?? prefill?.planDayId ?? "",
  );
  const [expenseDate, setExpenseDate] = useState(
    editingEntry?.expense_date ?? new Date().toISOString().slice(0, 10),
  );
  const [notes, setNotes] = useState(editingEntry?.notes ?? "");
  const [ratesData, setRatesData] = useState<FxRatesResponse | null>(() =>
    readCachedFxRates(),
  );
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchLiveFxRates(false).then(({ data }) => {
      if (active && data) setRatesData(data);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !submitting) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, open, submitting]);

  const effectiveRate = useMemo(() => {
    if (currency === baseCurrency) return 1;
    const manual = Number(customRateInput);
    if (customRateInput.trim() && Number.isFinite(manual) && manual > 0) {
      return manual;
    }
    if (customRates[currency] && customRates[currency] > 0) {
      return customRates[currency];
    }
    if (ratesData?.rates) {
      const cross = deriveCrossRate(ratesData.rates, currency, baseCurrency);
      if (cross !== null) return cross;
    }
    return null;
  }, [baseCurrency, currency, customRateInput, customRates, ratesData]);

  const numericAmount = Number(amountInput.replace(/,/g, ""));
  const amountMinor =
    Number.isFinite(numericAmount) && numericAmount > 0
      ? majorToMinor(numericAmount, currency)
      : 0;
  const convertedBaseMinor =
    amountMinor > 0 && effectiveRate !== null
      ? convertMinorAmount(amountMinor, currency, baseCurrency, effectiveRate)
      : 0;

  const exactAllocatedMinor = useMemo(() => {
    let sum = 0;
    for (const member of members) {
      const val = Number((exactValues[member.id] ?? "").replace(/,/g, ""));
      if (Number.isFinite(val) && val > 0) {
        sum += majorToMinor(val, currency);
      }
    }
    return sum;
  }, [currency, exactValues, members]);

  const exactRemainingMinor = amountMinor - exactAllocatedMinor;

  if (!open) return null;

  function toggleEqualMember(memberId: string) {
    setEqualMemberIds((current) =>
      current.includes(memberId)
        ? current.filter((id) => id !== memberId)
        : [...current, memberId],
    );
  }

  function handleCurrencyChange(nextCurrency: string) {
    setCurrency(nextCurrency);
    setCustomRateInput("");
    if (nextCurrency !== baseCurrency) {
      void saveCurrencyPreferences({ quick_converter_currency: nextCurrency });
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setError("");

    const finalTitle = title.trim();
    if (!finalTitle) {
      setError("Enter a title for this expense.");
      return;
    }
    if (amountMinor <= 0) {
      setError("Enter an amount greater than zero.");
      return;
    }
    if (currency !== baseCurrency && (effectiveRate === null || effectiveRate <= 0)) {
      setError("Exchange rate is unavailable. Enter a custom rate to continue.");
      setShowRateOverride(true);
      return;
    }

    const requestBody: Record<string, unknown> = {
      entry_type: isSettlement ? "settlement" : "expense",
      title: finalTitle,
      category: isSettlement ? "Settlement" : category,
      amount_minor: amountMinor,
      currency,
      fx_rate: currency === baseCurrency ? 1 : effectiveRate,
      paid_by_member_id: paidByMemberId,
      plan_day_id: planDayId || null,
      expense_date: expenseDate || null,
      notes: notes.trim() || null,
    };

    if (isSettlement) {
      requestBody.split_type = "settlement";
      requestBody.receiver_member_id = receiverMemberId;
    } else if (splitType === "equal") {
      if (equalMemberIds.length === 0) {
        setError("Select at least one member to split with.");
        return;
      }
      requestBody.split_type = "equal";
      requestBody.split_member_ids = equalMemberIds;
    } else if (splitType === "exact") {
      if (exactRemainingMinor !== 0) {
        setError(
          `Exact split amounts must add up to ${formatMinorAmount(amountMinor, currency)}.`,
        );
        return;
      }
      requestBody.split_type = "exact";
      requestBody.splits = members.map((member) => {
        const val = Number((exactValues[member.id] ?? "").replace(/,/g, ""));
        return {
          member_id: member.id,
          amount_minor:
            Number.isFinite(val) && val > 0 ? majorToMinor(val, currency) : 0,
        };
      });
    } else {
      const sharePayload = members.map((member) => {
        const val = Number((shareValues[member.id] ?? "0").replace(/,/g, ""));
        return {
          member_id: member.id,
          share_value: Number.isFinite(val) && val > 0 ? val : 0,
        };
      });
      if (!sharePayload.some((s) => s.share_value > 0)) {
        setError("Assign at least one positive share.");
        return;
      }
      requestBody.split_type = "shares";
      requestBody.splits = sharePayload;
    }

    if (!editingEntry) {
      requestBody.client_tx_id = createClientTxId();
      if (addedBy) {
        requestBody.added_by = addedBy;
      }
    }

    setSubmitting(true);
    const basePath = apiBasePath ?? `/api/finance/${trackerId}/entries`;
    const endpoint = editingEntry
      ? `${basePath}/${editingEntry.id}`
      : basePath;

    const buildOptimisticOfflineEntry = (): ExpenseEntry | null => {
      if (editingEntry) return null;
      const clientTxId = String(requestBody.client_tx_id ?? "");
      const fx = currency === baseCurrency ? 1 : (effectiveRate ?? 1);
      const baseAmt = convertMinorAmount(amountMinor, currency, baseCurrency, fx);
      let computed: { splits: ComputedSplit[] } | { error: string };
      if (isSettlement) {
        computed = calculateSettlementSplits(
          amountMinor,
          baseAmt,
          paidByMemberId,
          receiverMemberId,
        );
      } else if (splitType === "equal") {
        computed = calculateEqualSplits(amountMinor, baseAmt, equalMemberIds);
      } else if (splitType === "exact") {
        computed = calculateExactSplits(
          amountMinor,
          baseAmt,
          (requestBody.splits as Array<{ member_id: string; amount_minor: number }>).map(
            (s) => ({
              memberId: s.member_id,
              amountMinor: s.amount_minor,
            }),
          ),
        );
      } else {
        computed = calculateShareSplits(
          amountMinor,
          baseAmt,
          (requestBody.splits as Array<{ member_id: string; share_value: number }>).map(
            (s) => ({
              memberId: s.member_id,
              shareValue: s.share_value,
            }),
          ),
        );
      }
      if ("error" in computed) return null;
      const nowIso = new Date().toISOString();
      return {
        id: `offline:${clientTxId}`,
        tracker_id: trackerId,
        client_tx_id: clientTxId,
        entry_type: isSettlement ? "settlement" : "expense",
        title: finalTitle,
        category: isSettlement ? "Settlement" : category,
        amount_minor: amountMinor,
        currency,
        fx_rate: fx,
        base_amount_minor: baseAmt,
        paid_by_member_id: paidByMemberId,
        split_type: isSettlement ? "settlement" : splitType,
        plan_day_id: planDayId || null,
        expense_date: expenseDate || null,
        notes: notes.trim() || null,
        added_by: addedBy ?? null,
        created_at: nowIso,
        updated_at: nowIso,
        splits: computed.splits.map((s, idx) => ({
          id: `offline-split:${clientTxId}:${idx}`,
          entry_id: `offline:${clientTxId}`,
          member_id: s.memberId,
          share_value: s.shareValue,
          amount_minor: s.amountMinor,
          base_amount_minor: s.baseAmountMinor,
        })),
      };
    };

    if (
      !editingEntry &&
      onQueueOffline &&
      typeof navigator !== "undefined" &&
      !navigator.onLine
    ) {
      const optimisticEntry = buildOptimisticOfflineEntry();
      if (optimisticEntry) {
        await onQueueOffline({
          clientTxId: String(requestBody.client_tx_id),
          endpointUrl: endpoint,
          body: requestBody,
          optimisticEntry,
        });
        setSubmitting(false);
        onClose();
        return;
      }
    }

    try {
      const response = await fetch(endpoint, {
        method: editingEntry ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(requestBody),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        entry?: ExpenseEntry | null;
        balances?: MemberBalance[];
        settlements?: SuggestedSettlement[];
        total_spent_minor?: number;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to save expense.");
      }
      onSaved({
        entry: payload.entry ?? null,
        balances: payload.balances ?? [],
        settlements: payload.settlements ?? [],
        total_spent_minor: payload.total_spent_minor ?? 0,
        isEdit: Boolean(editingEntry),
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save expense.");
      setSubmitting(false);
    }
  }

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-entry-modal-title"
      onClick={(event) => {
        if (event.target === event.currentTarget && !submitting) onClose();
      }}
    >
      <div className="finance-modal finance-entry-modal">
        <div className="finance-modal-header">
          <div>
            <p className="plan-kicker">
              {isSettlement ? "SETTLEMENT" : "EXPENSE"}
            </p>
            <h2 id="expense-entry-modal-title">
              {editingEntry
                ? isSettlement
                  ? "Edit Settlement"
                  : "Edit Expense"
                : "Add Expense"}
            </h2>
          </div>
          <button
            type="button"
            className="finance-modal-close"
            aria-label="Close modal"
            disabled={submitting}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <form className="finance-modal-form" onSubmit={handleSubmit}>
          <div className="finance-modal-body">
            <div className="finance-form-row-2">
              <div className="finance-form-field">
                <label className="finance-field-label" htmlFor="entry-amount">
                  Amount
                </label>
                <input
                  id="entry-amount"
                  className="finance-input finance-amount-lg"
                  type="text"
                  inputMode="decimal"
                  value={amountInput}
                  onChange={(event) => setAmountInput(event.target.value)}
                  placeholder="0.00"
                  autoFocus
                  required
                />
              </div>

              <div className="finance-form-field">
                <label className="finance-field-label" htmlFor="entry-currency">
                  Currency
                </label>
                <select
                  id="entry-currency"
                  className="finance-select"
                  value={currency}
                  onChange={(event) => handleCurrencyChange(event.target.value)}
                >
                  {SUPPORTED_CURRENCIES.map((item) => (
                    <option key={item.code} value={item.code}>
                      {item.code} - {item.name}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {currency !== baseCurrency && (
              <div className="finance-fx-preview-bar">
                <div>
                  <span>
                    Converts to{" "}
                    <strong>
                      {formatMinorAmount(convertedBaseMinor, baseCurrency)}
                    </strong>
                  </span>
                  <small>
                    {effectiveRate !== null
                      ? formatFxRateDisplay(effectiveRate, currency, baseCurrency)
                          .fullLabel
                      : "Live rate unavailable"}
                  </small>
                </div>
                <button
                  type="button"
                  className="finance-text-btn"
                  onClick={() => setShowRateOverride((v) => !v)}
                >
                  {showRateOverride ? "Hide rate" : "Override rate"}
                </button>
              </div>
            )}

            {currency !== baseCurrency && showRateOverride && (
              <div className="finance-form-field">
                <label className="finance-field-label" htmlFor="entry-fx-rate">
                  Custom rate (1 {currency} in {baseCurrency})
                </label>
                <input
                  id="entry-fx-rate"
                  className="finance-input"
                  type="text"
                  inputMode="decimal"
                  value={customRateInput}
                  onChange={(event) => setCustomRateInput(event.target.value)}
                  placeholder={
                    effectiveRate !== null
                      ? effectiveRate < 0.01
                        ? effectiveRate.toPrecision(4)
                        : effectiveRate.toFixed(4)
                      : "0.305"
                  }
                />
              </div>
            )}

            <div className="finance-form-field">
              <label className="finance-field-label" htmlFor="entry-title">
                Title
              </label>
              <input
                id="entry-title"
                className="finance-input"
                type="text"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="e.g. Ramen dinner, Shinkansen tickets"
                maxLength={120}
                required
              />
            </div>

            <div className="finance-form-row-2">
              {!isSettlement && (
                <div className="finance-form-field">
                  <label
                    className="finance-field-label"
                    htmlFor="entry-category"
                  >
                    Category
                  </label>
                  <select
                    id="entry-category"
                    className="finance-select"
                    value={category}
                    onChange={(event) => setCategory(event.target.value)}
                  >
                    {EXPENSE_ONLY_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="finance-form-field">
                <label className="finance-field-label" htmlFor="entry-paid-by">
                  Paid by
                </label>
                <select
                  id="entry-paid-by"
                  className="finance-select"
                  value={paidByMemberId}
                  onChange={(event) => setPaidByMemberId(event.target.value)}
                >
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </div>

              {isSettlement && (
                <div className="finance-form-field">
                  <label
                    className="finance-field-label"
                    htmlFor="entry-receiver"
                  >
                    Paid to
                  </label>
                  <select
                    id="entry-receiver"
                    className="finance-select"
                    value={receiverMemberId}
                    onChange={(event) => setReceiverMemberId(event.target.value)}
                  >
                    {members.map((member) => (
                      <option key={member.id} value={member.id}>
                        {member.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            <div className="finance-form-row-2">
              <div className="finance-form-field">
                <label className="finance-field-label" htmlFor="entry-date">
                  Date
                </label>
                <input
                  id="entry-date"
                  className="finance-input"
                  type="date"
                  value={expenseDate}
                  onChange={(event) => setExpenseDate(event.target.value)}
                />
              </div>

              {planDays.length > 0 && (
                <div className="finance-form-field">
                  <label className="finance-field-label" htmlFor="entry-day">
                    Plan day (optional)
                  </label>
                  <select
                    id="entry-day"
                    className="finance-select"
                    value={planDayId}
                    onChange={(event) => setPlanDayId(event.target.value)}
                  >
                    <option value="">Untagged</option>
                    {planDays.map((day) => (
                      <option key={day.id} value={day.id}>
                        Day {day.day_number}
                        {day.title && day.title !== `Day ${day.day_number}`
                          ? ` · ${day.title}`
                          : ""}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {!isSettlement && (
              <div className="finance-split-section">
                <div className="finance-split-header">
                  <span className="finance-field-label">Split mode</span>
                  <div
                    className="finance-segmented"
                    role="tablist"
                    aria-label="Split mode"
                  >
                    {(["equal", "exact", "shares"] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        role="tab"
                        aria-selected={splitType === mode}
                        className={splitType === mode ? "is-active" : ""}
                        onClick={() => setSplitType(mode)}
                      >
                        {mode === "equal"
                          ? "Equal"
                          : mode === "exact"
                            ? "Exact"
                            : "Shares"}
                      </button>
                    ))}
                  </div>
                </div>

                {splitType === "equal" && (
                  <div className="finance-split-list">
                    {members.map((member) => {
                      const checked = equalMemberIds.includes(member.id);
                      const perPerson =
                        checked && equalMemberIds.length > 0 && amountMinor > 0
                          ? Math.round(amountMinor / equalMemberIds.length)
                          : 0;
                      return (
                        <label
                          key={member.id}
                          className={`finance-split-check-row ${checked ? "is-checked" : ""}`}
                        >
                          <span className="finance-split-check-left">
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleEqualMember(member.id)}
                            />
                            <span>{member.name}</span>
                          </span>
                          <small>
                            {checked && amountMinor > 0
                              ? formatMinorAmount(perPerson, currency)
                              : "-"}
                          </small>
                        </label>
                      );
                    })}
                  </div>
                )}

                {splitType === "exact" && (
                  <div className="finance-split-list">
                    {members.map((member) => (
                      <div key={member.id} className="finance-split-input-row">
                        <label htmlFor={`exact-${member.id}`}>
                          {member.name}
                        </label>
                        <input
                          id={`exact-${member.id}`}
                          className="finance-input finance-split-num-input"
                          type="text"
                          inputMode="decimal"
                          value={exactValues[member.id] ?? ""}
                          onChange={(event) =>
                            setExactValues((current) => ({
                              ...current,
                              [member.id]: event.target.value,
                            }))
                          }
                          placeholder="0.00"
                        />
                      </div>
                    ))}
                    <p
                      className={`finance-split-validation ${
                        exactRemainingMinor === 0 ? "is-valid" : "is-warn"
                      }`}
                    >
                      {exactRemainingMinor === 0
                        ? "Split matches total exactly."
                        : exactRemainingMinor > 0
                          ? `Remaining to assign: ${formatMinorAmount(exactRemainingMinor, currency)}`
                          : `Over-assigned by ${formatMinorAmount(-exactRemainingMinor, currency)}`}
                    </p>
                  </div>
                )}

                {splitType === "shares" && (
                  <div className="finance-split-list">
                    {members.map((member) => (
                      <div key={member.id} className="finance-split-input-row">
                        <label htmlFor={`share-${member.id}`}>
                          {member.name}
                        </label>
                        <input
                          id={`share-${member.id}`}
                          className="finance-input finance-split-num-input"
                          type="text"
                          inputMode="decimal"
                          value={shareValues[member.id] ?? "0"}
                          onChange={(event) =>
                            setShareValues((current) => ({
                              ...current,
                              [member.id]: event.target.value,
                            }))
                          }
                          placeholder="1"
                        />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="finance-form-field">
              <label className="finance-field-label" htmlFor="entry-notes">
                Notes (optional)
              </label>
              <textarea
                id="entry-notes"
                className="finance-textarea"
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Receipt note, table split detail..."
                maxLength={500}
              />
            </div>

            {error && (
              <p className="finance-form-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="finance-modal-footer">
            <button
              type="button"
              className="finance-secondary-btn"
              disabled={submitting}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="finance-primary-btn"
              disabled={submitting}
            >
              {submitting
                ? "Saving..."
                : editingEntry
                  ? "Save Changes"
                  : "Save Expense"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
