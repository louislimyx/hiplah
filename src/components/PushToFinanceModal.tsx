"use client";

import { useEffect, useMemo, useState } from "react";
import {
  SUPPORTED_CURRENCIES,
  convertMinorAmount,
  deriveCrossRate,
  formatMinorAmount,
  majorToMinor,
  minorToMajor,
} from "@/lib/financeMath";
import { fetchLiveFxRates, readCachedFxRates } from "@/lib/financeClientRates";
import {
  formatVaultDayKey,
  type VaultBooking,
  type VaultFinanceTrackerContext,
  type VaultPlanDayOption,
} from "@/lib/vault-types";

const PUSHABLE_CATEGORIES = [
  "Stay",
  "Transport",
  "Activities",
  "Food",
  "Shopping",
  "General",
] as const;

function mapVaultCategoryToFinance(category: string): string {
  switch (category) {
    case "hotel":
      return "Stay";
    case "flight":
    case "car_rental":
    case "train_ferry":
      return "Transport";
    case "tour":
    case "ticket":
      return "Activities";
    default:
      return "General";
  }
}

export default function PushToFinanceModal({
  vaultId,
  tracker,
  planDays,
  booking,
  onClose,
  onPushed,
}: {
  vaultId: string;
  tracker: VaultFinanceTrackerContext;
  planDays: VaultPlanDayOption[];
  booking: VaultBooking;
  onClose: () => void;
  onPushed: (result: {
    entryId: string;
    savedAmountMinor: number | null;
    savedCurrency: string | null;
  }) => void;
}) {
  const initialDate = useMemo(() => {
    const key = formatVaultDayKey(booking.start_at, booking.timezone);
    return key === "unscheduled" ? "" : key;
  }, [booking.start_at, booking.timezone]);

  const initialCurrency = booking.currency || tracker.base_currency;
  const initialAmount =
    booking.amount_minor !== null && booking.currency
      ? String(minorToMajor(booking.amount_minor, booking.currency))
      : "";

  const [title, setTitle] = useState(booking.title);
  const [category, setCategory] = useState(() =>
    mapVaultCategoryToFinance(booking.category),
  );
  const [expenseDate, setExpenseDate] = useState(initialDate);
  const [currency, setCurrency] = useState(initialCurrency);
  const [amountDraft, setAmountDraft] = useState(initialAmount);
  const [saveCostToBooking, setSaveCostToBooking] = useState(
    booking.amount_minor === null,
  );
  const [paidByMemberId, setPaidByMemberId] = useState(
    tracker.members[0]?.id ?? "",
  );
  // Default split: Equal among all for Shared bookings; Personal (payer only) for Personal bookings
  const [splitMemberIds, setSplitMemberIds] = useState<string[]>(() => {
    if (booking.visibility === "shared") {
      return tracker.members.map((m) => m.id);
    }
    return tracker.members[0] ? [tracker.members[0].id] : [];
  });
  const [planDayId, setPlanDayId] = useState(() => {
    if (!initialDate) return "";
    return planDays.find((d) => d.plan_date === initialDate)?.id ?? "";
  });

  const [liveRates, setLiveRates] = useState<Record<string, number> | null>(
    () => readCachedFxRates()?.rates ?? null,
  );
  const [customFxDraft, setCustomFxDraft] = useState<string>("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    fetchLiveFxRates(false).then(({ data }) => {
      if (active && data?.rates) setLiveRates(data.rates);
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  const resolvedFxRate = useMemo(() => {
    if (currency === tracker.base_currency) return 1;
    if (customFxDraft.trim()) {
      const parsed = Number(customFxDraft);
      if (Number.isFinite(parsed) && parsed > 0) return parsed;
    }
    const trackerRate = tracker.fx_rates[currency];
    if (typeof trackerRate === "number" && trackerRate > 0) return trackerRate;
    if (liveRates) {
      const derived = deriveCrossRate(liveRates, currency, tracker.base_currency);
      if (derived && derived > 0) return Math.round(derived * 1e6) / 1e6;
    }
    return null;
  }, [currency, customFxDraft, liveRates, tracker.base_currency, tracker.fx_rates]);

  const previewBaseMinor = useMemo(() => {
    const num = Number(amountDraft);
    if (!Number.isFinite(num) || num <= 0 || !resolvedFxRate) return null;
    const minor = majorToMinor(num, currency);
    return convertMinorAmount(
      minor,
      currency,
      tracker.base_currency,
      resolvedFxRate,
    );
  }, [amountDraft, currency, resolvedFxRate, tracker.base_currency]);

  function toggleSplitMember(memberId: string) {
    setSplitMemberIds((current) =>
      current.includes(memberId)
        ? current.filter((id) => id !== memberId)
        : [...current, memberId],
    );
  }

  async function handleConfirm(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    const parsedNum = Number(amountDraft);
    if (!Number.isFinite(parsedNum) || parsedNum <= 0) {
      setError("Enter a valid amount greater than zero.");
      return;
    }
    if (!resolvedFxRate || resolvedFxRate <= 0) {
      setError(`Enter an exchange rate for ${currency} to ${tracker.base_currency}.`);
      return;
    }
    if (!paidByMemberId) {
      setError("Select who paid for this booking.");
      return;
    }
    if (splitMemberIds.length === 0) {
      setError("Select at least one member for the split.");
      return;
    }

    setSaving(true);
    setError("");
    try {
      const amountMinor = majorToMinor(parsedNum, currency);
      const response = await fetch(
        `/api/vault/${vaultId}/bookings/${booking.id}/push-finance`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            title: title.trim(),
            category,
            amountMinor,
            currency,
            fxRate: resolvedFxRate,
            paidByMemberId,
            splitMemberIds,
            expenseDate: expenseDate || null,
            planDayId: planDayId || null,
            saveCostToBooking: booking.amount_minor === null && saveCostToBooking,
          }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        entryId?: string;
        savedAmountMinor?: number | null;
        savedCurrency?: string | null;
        error?: string;
      };
      if (!response.ok || !payload.entryId) {
        throw new Error(
          payload.error ?? "Unable to push booking to Expense Tracker.",
        );
      }
      onPushed({
        entryId: payload.entryId,
        savedAmountMinor: payload.savedAmountMinor ?? booking.amount_minor,
        savedCurrency: payload.savedCurrency ?? booking.currency,
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to push booking to Expense Tracker.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      className="plan-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving) onClose();
      }}
    >
      <section
        className="plan-modal vault-booking-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="push-finance-title"
      >
        <div className="plan-modal-header">
          <div>
            <p className="plan-kicker">PUSH TO EXPENSE TRACKER</p>
            <h2 id="push-finance-title">{tracker.title}</h2>
          </div>
          <button
            type="button"
            className="plan-icon-button"
            disabled={saving}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <form className="vault-form" onSubmit={handleConfirm}>
          <div className="vault-form-body">
            <label className="vault-field">
              <span>Expense title</span>
              <input
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <div className="vault-field-grid">
              <label className="vault-field">
                <span>Amount *</span>
                <input
                  type="number"
                  step="any"
                  min="0"
                  required
                  placeholder="0.00"
                  value={amountDraft}
                  onChange={(e) => setAmountDraft(e.target.value)}
                />
              </label>

              <label className="vault-field">
                <span>Currency</span>
                <select
                  className="vault-select"
                  value={currency}
                  onChange={(e) => {
                    setCurrency(e.target.value);
                    setCustomFxDraft("");
                  }}
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} - {c.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {booking.amount_minor === null && (
              <label className="vault-checkbox-label">
                <input
                  type="checkbox"
                  checked={saveCostToBooking}
                  onChange={(e) => setSaveCostToBooking(e.target.checked)}
                />
                <span>Also save this amount onto the Vault booking</span>
              </label>
            )}

            {currency !== tracker.base_currency && (
              <div className="vault-field-grid">
                <label className="vault-field">
                  <span>
                    FX rate (1 {currency} = ? {tracker.base_currency})
                  </span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    placeholder={
                      resolvedFxRate ? String(resolvedFxRate) : "Enter rate"
                    }
                    value={customFxDraft}
                    onChange={(e) => setCustomFxDraft(e.target.value)}
                  />
                </label>

                <div className="vault-field">
                  <span>Converted total</span>
                  <div className="vault-fx-preview">
                    {previewBaseMinor !== null
                      ? formatMinorAmount(
                          previewBaseMinor,
                          tracker.base_currency,
                        )
                      : "Enter amount & rate"}
                  </div>
                </div>
              </div>
            )}

            <div className="vault-field-grid">
              <label className="vault-field">
                <span>Category</span>
                <select
                  className="vault-select"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                >
                  {PUSHABLE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="vault-field">
                <span>Expense date</span>
                <input
                  type="date"
                  value={expenseDate}
                  onChange={(e) => setExpenseDate(e.target.value)}
                />
              </label>
            </div>

            <div className="vault-field-grid">
              <label className="vault-field">
                <span>Paid by</span>
                <select
                  className="vault-select"
                  value={paidByMemberId}
                  onChange={(e) => setPaidByMemberId(e.target.value)}
                >
                  {tracker.members.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.name}
                    </option>
                  ))}
                </select>
              </label>

              {planDays.length > 0 && tracker.plan_id && (
                <label className="vault-field">
                  <span>Plan day (optional)</span>
                  <select
                    className="vault-select"
                    value={planDayId}
                    onChange={(e) => setPlanDayId(e.target.value)}
                  >
                    <option value="">No specific day</option>
                    {planDays.map((d) => (
                      <option key={d.id} value={d.id}>
                        Day {d.day_number}
                        {d.plan_date ? ` (${d.plan_date})` : ""}
                      </option>
                    ))}
                  </select>
                </label>
              )}
            </div>

            <div className="vault-drawer-section">
              <div className="vault-drawer-section-head">
                <span className="vault-section-kicker">
                  SPLIT EQUALLY AMONG ({splitMemberIds.length})
                </span>
                <div className="vault-inline-split-presets">
                  <button
                    type="button"
                    className="plan-secondary-button vault-small-btn"
                    onClick={() =>
                      setSplitMemberIds(tracker.members.map((m) => m.id))
                    }
                  >
                    All
                  </button>
                  <button
                    type="button"
                    className="plan-secondary-button vault-small-btn"
                    onClick={() =>
                      setSplitMemberIds(paidByMemberId ? [paidByMemberId] : [])
                    }
                  >
                    Payer only
                  </button>
                </div>
              </div>
              <p className="vault-hint">
                Defaulted from booking privacy (
                {booking.visibility === "shared"
                  ? "Shared -> Equal among all"
                  : "Personal -> Payer only"}
                ).
              </p>
              <div className="vault-member-chips">
                {tracker.members.map((member) => {
                  const active = splitMemberIds.includes(member.id);
                  return (
                    <button
                      key={member.id}
                      type="button"
                      className={`vault-member-chip ${active ? "is-active" : ""}`}
                      onClick={() => toggleSplitMember(member.id)}
                    >
                      {member.name}
                    </button>
                  );
                })}
              </div>
            </div>

            {error && (
              <p className="plan-error" role="alert">
                {error}
              </p>
            )}
          </div>

          <div className="vault-modal-actions">
            <button
              type="button"
              className="plan-secondary-button"
              disabled={saving}
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="plan-primary-button"
              disabled={saving}
            >
              {saving ? "Logging..." : "Add to Expense Tracker"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
