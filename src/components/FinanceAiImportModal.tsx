"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildFinanceNotesPrompt,
  buildFinanceScreenshotsPrompt,
  IMPORTABLE_CATEGORIES,
  parseFinanceImportJson,
  resolveImportedRowFx,
  type FxRateSource,
  type ImportableCategory,
  type ParsedFinanceImportRow,
} from "@/lib/financeImport";
import {
  convertMinorAmount,
  formatMinorAmount,
  getCurrencyDecimals,
  majorToMinor,
  minorToMajor,
  SUPPORTED_CURRENCIES,
} from "@/lib/financeMath";
import { fetchLiveFxRates, readCachedFxRates } from "@/lib/financeClientRates";
import type {
  ExpenseEntry,
  ExpenseTrackerMember,
  FinancePlanDaySummary,
  FxRatesResponse,
} from "@/lib/finance-types";
import type { MemberBalance, SuggestedSettlement } from "@/lib/financeMath";

export type FinanceAiImportModalProps = {
  open: boolean;
  onClose: () => void;
  trackerId: string;
  baseCurrency: string;
  customRates: Record<string, number>;
  members: ExpenseTrackerMember[];
  planDays: FinancePlanDaySummary[];
  existingEntries: ExpenseEntry[];
  importEndpoint?: string;
  defaultPaidByMemberId?: string;
  addedBy?: string | null;
  onImported: (result: {
    importedCount: number;
    entries: ExpenseEntry[];
    balances: MemberBalance[];
    settlements: SuggestedSettlement[];
    total_spent_minor: number;
  }) => void;
  onUnauthorized?: () => void;
};

type PromptMode = "screenshots" | "notes";
type DefaultSplitMode = "all" | "payer" | "custom";

function createBatchId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `ai-${crypto.randomUUID().slice(0, 18)}`;
  }
  return `ai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function formatRateSourceLabel(source: FxRateSource): string {
  switch (source) {
    case "statement":
      return "Statement rate";
    case "tracker":
      return "Tracker rate";
    case "live":
      return "Live rate";
    case "manual":
      return "Custom rate";
    case "missing":
      return "Rate needed";
    default:
      return "Base currency";
  }
}

export default function FinanceAiImportModal({
  open,
  onClose,
  trackerId,
  baseCurrency,
  customRates,
  members,
  planDays,
  existingEntries,
  importEndpoint,
  defaultPaidByMemberId,
  addedBy,
  onImported,
  onUnauthorized,
}: FinanceAiImportModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [promptMode, setPromptMode] = useState<PromptMode>("screenshots");
  const [showFullPrompt, setShowFullPrompt] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rawText, setRawText] = useState("");
  const [parseError, setParseError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);

  // Step 2 state
  const [rows, setRows] = useState<ParsedFinanceImportRow[]>([]);
  const [amountDrafts, setAmountDrafts] = useState<Record<string, string>>({});
  const [rateDrafts, setRateDrafts] = useState<Record<string, string>>({});
  const [batchId, setBatchId] = useState(() => createBatchId());
  const [defaultPaidBy, setDefaultPaidBy] = useState(
    defaultPaidByMemberId ?? members[0]?.id ?? "",
  );
  const [defaultSplitMode, setDefaultSplitMode] =
    useState<DefaultSplitMode>("all");
  const [customSplitMemberIds, setCustomSplitMemberIds] = useState<string[]>(
    () => members.map((m) => m.id),
  );
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");

  const [ratesData, setRatesData] = useState<FxRatesResponse | null>(() =>
    readCachedFxRates(),
  );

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
      if (event.key === "Escape" && !importing) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [importing, onClose, open]);

  const memberNames = useMemo(() => members.map((m) => m.name), [members]);
  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const member of members) {
      map.set(member.id, member.name);
    }
    return map;
  }, [members]);

  const promptText = useMemo(() => {
    const ctx = { baseCurrency, members: memberNames };
    return promptMode === "screenshots"
      ? buildFinanceScreenshotsPrompt(ctx)
      : buildFinanceNotesPrompt(ctx);
  }, [baseCurrency, memberNames, promptMode]);

  const effectiveDefaultPaidBy =
    defaultPaidBy && memberNameById.has(defaultPaidBy)
      ? defaultPaidBy
      : (members[0]?.id ?? "");

  const allMemberIds = useMemo(() => members.map((m) => m.id), [members]);

  const selectedRows = useMemo(
    () =>
      rows.filter(
        (row) =>
          row.selected &&
          row.currencyValid &&
          row.amountMinor > 0 &&
          row.fxRate !== null &&
          row.fxRate > 0 &&
          row.baseAmountMinor !== null &&
          row.title.trim().length > 0,
      ),
    [rows],
  );

  const selectedTotalBaseMinor = useMemo(
    () =>
      selectedRows.reduce((sum, row) => sum + (row.baseAmountMinor ?? 0), 0),
    [selectedRows],
  );

  const duplicateCount = useMemo(
    () => rows.filter((row) => row.isPossibleDuplicate).length,
    [rows],
  );

  const skippedDuplicateCount = useMemo(
    () => rows.filter((row) => row.isPossibleDuplicate && !row.selected).length,
    [rows],
  );

  if (!open) return null;

  async function handleCopyPrompt() {
    try {
      await navigator.clipboard.writeText(promptText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setParseError("Unable to copy prompt. Select and copy it manually.");
    }
  }

  function handlePreviewExpenses() {
    setParseError("");
    setImportError("");
    const result = parseFinanceImportJson(rawText, {
      baseCurrency,
      customRates,
      liveRatesFromUsd: ratesData?.rates ?? null,
      members: members.map((m) => ({ id: m.id, name: m.name })),
      planDays,
      existingEntries,
    });

    if (!result.ok) {
      setParseError(result.error);
      return;
    }

    const nextAmountDrafts: Record<string, string> = {};
    const nextRateDrafts: Record<string, string> = {};
    for (const row of result.rows) {
      const decimals = row.currencyValid ? getCurrencyDecimals(row.currency) : 2;
      nextAmountDrafts[row.rowKey] = row.amountMajor.toFixed(decimals);
      nextRateDrafts[row.rowKey] =
        row.fxRate !== null && row.currency !== baseCurrency
          ? String(row.fxRate)
          : "";
    }

    setRows(result.rows);
    setAmountDrafts(nextAmountDrafts);
    setRateDrafts(nextRateDrafts);
    setWarnings(result.warnings);
    setBatchId(createBatchId());
    setStep(2);
  }

  function updateRow(
    rowKey: string,
    updater: (row: ParsedFinanceImportRow) => ParsedFinanceImportRow,
  ) {
    setRows((current) =>
      current.map((row) => (row.rowKey === rowKey ? updater(row) : row)),
    );
  }

  function handleRowAmountChange(rowKey: string, rawValue: string) {
    setAmountDrafts((current) => ({ ...current, [rowKey]: rawValue }));
    const numeric = Number(rawValue.replace(/,/g, ""));
    updateRow(rowKey, (row) => {
      if (!Number.isFinite(numeric) || numeric <= 0) {
        return {
          ...row,
          amountMajor: 0,
          amountMinor: 0,
          baseAmountMinor: null,
          selected: false,
        };
      }
      const nextMinor = row.currencyValid
        ? majorToMinor(numeric, row.currency)
        : Math.round(numeric * 100);
      const nextBaseMinor =
        row.currencyValid && row.fxRate !== null && row.fxRate > 0
          ? convertMinorAmount(nextMinor, row.currency, baseCurrency, row.fxRate)
          : null;
      return {
        ...row,
        amountMajor: numeric,
        amountMinor: nextMinor,
        baseAmountMinor: nextBaseMinor,
      };
    });
  }

  function handleRowCurrencyChange(rowKey: string, nextCurrency: string) {
    updateRow(rowKey, (row) => {
      const amountMinor =
        row.amountMajor > 0 ? majorToMinor(row.amountMajor, nextCurrency) : 0;
      const fx = resolveImportedRowFx({
        currency: nextCurrency,
        currencyValid: true,
        amountMajor: row.amountMajor,
        amountMinor,
        billedAmountMajor: null,
        billedCurrency: null,
        baseCurrency,
        customRates,
        liveRatesFromUsd: ratesData?.rates ?? null,
      });
      setRateDrafts((current) => ({
        ...current,
        [rowKey]:
          fx.fxRate !== null && nextCurrency !== baseCurrency
            ? String(fx.fxRate)
            : "",
      }));
      const warning =
        fx.fxRate === null
          ? `Rate for ${nextCurrency} to ${baseCurrency} unavailable. Enter a rate to import.`
          : null;
      return {
        ...row,
        currency: nextCurrency,
        currencyValid: true,
        amountMinor,
        billedAmountMajor: null,
        billedAmountMinor: null,
        billedCurrency: null,
        fxRate: fx.fxRate,
        fxRateSource: fx.fxRateSource,
        baseAmountMinor: fx.baseAmountMinor,
        warning,
        selected:
          fx.fxRate !== null && amountMinor > 0 && !row.isPossibleDuplicate
            ? true
            : row.selected && fx.fxRate !== null,
      };
    });
  }

  function handleRowManualRateChange(rowKey: string, rawRate: string) {
    setRateDrafts((current) => ({ ...current, [rowKey]: rawRate }));
    const parsedRate = Number(rawRate.replace(/,/g, ""));
    updateRow(rowKey, (row) => {
      if (!Number.isFinite(parsedRate) || parsedRate <= 0) {
        return {
          ...row,
          fxRate: null,
          fxRateSource: "missing",
          baseAmountMinor: null,
          warning: `Enter a valid rate for ${row.currency} to ${baseCurrency}.`,
          selected: false,
        };
      }
      const rounded = Math.round(parsedRate * 1e8) / 1e8;
      const nextBase = convertMinorAmount(
        row.amountMinor,
        row.currency,
        baseCurrency,
        rounded,
      );
      return {
        ...row,
        fxRate: rounded,
        fxRateSource: "manual",
        baseAmountMinor: nextBase,
        warning: null,
      };
    });
  }

  function resolveEffectiveSplitIds(
    row: ParsedFinanceImportRow,
    effectivePayerId: string,
  ): string[] {
    if (row.splitMemberIds && row.splitMemberIds.length > 0) {
      return row.splitMemberIds;
    }
    if (defaultSplitMode === "payer") {
      return effectivePayerId ? [effectivePayerId] : allMemberIds;
    }
    if (defaultSplitMode === "custom") {
      return customSplitMemberIds.length > 0
        ? customSplitMemberIds
        : allMemberIds;
    }
    return allMemberIds;
  }

  function formatRowSplitLabel(
    row: ParsedFinanceImportRow,
    effectivePayerId: string,
  ): string {
    const ids = resolveEffectiveSplitIds(row, effectivePayerId);
    if (ids.length === members.length && members.length > 1) {
      return `Equal (${ids.length})`;
    }
    if (ids.length === 1) {
      const name = memberNameById.get(ids[0]) ?? "1 member";
      return ids[0] === effectivePayerId ? `${name} only` : `For ${name}`;
    }
    return ids
      .map((id) => memberNameById.get(id) ?? "Member")
      .slice(0, 3)
      .join(", ") + (ids.length > 3 ? ` +${ids.length - 3}` : "");
  }

  function handleSelectAllValid() {
    setRows((current) =>
      current.map((row) => ({
        ...row,
        selected:
          row.currencyValid &&
          row.amountMinor > 0 &&
          row.fxRate !== null &&
          row.fxRate > 0,
      })),
    );
  }

  function handleUncheckDuplicates() {
    setRows((current) =>
      current.map((row) =>
        row.isPossibleDuplicate ? { ...row, selected: false } : row,
      ),
    );
  }

  function toggleCustomSplitMember(memberId: string) {
    setCustomSplitMemberIds((current) => {
      if (current.includes(memberId)) {
        return current.length > 1
          ? current.filter((id) => id !== memberId)
          : current;
      }
      return [...current, memberId];
    });
  }

  async function handleConfirmImport() {
    if (importing || selectedRows.length === 0) return;
    setImporting(true);
    setImportError("");

    const entriesPayload = selectedRows.map((row, index) => {
      const effectivePayerId = row.paidByMemberId ?? effectiveDefaultPaidBy;
      const splitMemberIds = resolveEffectiveSplitIds(row, effectivePayerId);
      return {
        client_tx_id: `${batchId}-${index}`,
        title: row.title.trim(),
        category: row.category,
        amount_minor: row.amountMinor,
        currency: row.currency,
        fx_rate: row.currency === baseCurrency ? 1 : row.fxRate,
        base_amount_minor: row.baseAmountMinor,
        paid_by_member_id: effectivePayerId,
        split_member_ids: splitMemberIds,
        plan_day_id: row.planDayId || null,
        expense_date: row.date || null,
        notes: row.notes.trim() || null,
      };
    });

    try {
      const endpoint = importEndpoint ?? `/api/finance/${trackerId}/import`;
      const response = await fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          entries: entriesPayload,
          ...(addedBy ? { added_by: addedBy } : {}),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        importedCount?: number;
        entries?: ExpenseEntry[];
        balances?: MemberBalance[];
        settlements?: SuggestedSettlement[];
        total_spent_minor?: number;
      };
      if (!response.ok) {
        if (
          (response.status === 401 || response.status === 404) &&
          onUnauthorized
        ) {
          onUnauthorized();
          onClose();
          return;
        }
        throw new Error(payload.error ?? "Unable to import expenses.");
      }

      onImported({
        importedCount: payload.importedCount ?? entriesPayload.length,
        entries: payload.entries ?? [],
        balances: payload.balances ?? [],
        settlements: payload.settlements ?? [],
        total_spent_minor: payload.total_spent_minor ?? 0,
      });
      onClose();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Unable to import expenses.",
      );
      setImporting(false);
    }
  }

  return (
    <div
      className="modal-backdrop finance-ai-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !importing) onClose();
      }}
    >
      <section
        className="finance-modal finance-ai-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="finance-ai-import-title"
      >
        <div className="finance-modal-header">
          <div>
            <p className="plan-kicker">BRING YOUR OWN AI</p>
            <h2 id="finance-ai-import-title">Import Expenses from AI</h2>
          </div>
          <button
            type="button"
            className="finance-modal-close"
            aria-label="Close AI import"
            disabled={importing}
            onClick={onClose}
          >
            ×
          </button>
        </div>

        {step === 1 ? (
          <div className="finance-modal-body finance-ai-body">
            <div className="finance-ai-step-block">
              <div className="finance-ai-mode-tabs" role="tablist" aria-label="Import source">
                <button
                  type="button"
                  role="tab"
                  aria-selected={promptMode === "screenshots"}
                  className={promptMode === "screenshots" ? "is-active" : ""}
                  onClick={() => setPromptMode("screenshots")}
                >
                  Screenshots &amp; statements
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={promptMode === "notes"}
                  className={promptMode === "notes" ? "is-active" : ""}
                  onClick={() => setPromptMode("notes")}
                >
                  Notes &amp; chats
                </button>
              </div>

              <p className="finance-ai-helper">
                1. Copy this prompt and paste it with your bank screenshots or notes into ChatGPT, Gemini, or Claude. 2. Paste the JSON reply below.
              </p>

              <pre
                className={`finance-ai-prompt-box ${
                  showFullPrompt ? "" : "is-collapsed"
                }`}
              >
                {promptText}
              </pre>

              <div className="finance-ai-prompt-actions">
                <button
                  type="button"
                  className="finance-text-btn"
                  onClick={() => setShowFullPrompt((v) => !v)}
                >
                  {showFullPrompt ? "Hide full prompt" : "Show full prompt"}
                </button>
                <button
                  type="button"
                  className="finance-primary-btn finance-ai-copy-btn"
                  onClick={() => void handleCopyPrompt()}
                >
                  {copied ? "Copied" : "Copy Prompt"}
                </button>
              </div>
            </div>

            <div className="finance-ai-step-block finance-ai-paste-block">
              <label
                className="finance-field-label"
                htmlFor="finance-ai-json-input"
              >
                Paste AI JSON reply
              </label>
              <textarea
                id="finance-ai-json-input"
                className="finance-ai-json-textarea"
                value={rawText}
                onChange={(event) => {
                  setRawText(event.target.value);
                  setParseError("");
                }}
                placeholder="Paste AI JSON here..."
                spellCheck={false}
              />

              {parseError && (
                <p className="finance-form-error" role="alert">
                  {parseError}
                </p>
              )}
            </div>
          </div>
        ) : (
          <div className="finance-modal-body finance-ai-body">
            <div className="finance-ai-defaults-bar">
              <div className="finance-form-field">
                <label
                  className="finance-field-label"
                  htmlFor="ai-default-paid-by"
                >
                  Default paid by
                </label>
                <select
                  id="ai-default-paid-by"
                  className="finance-select"
                  value={effectiveDefaultPaidBy}
                  onChange={(event) => setDefaultPaidBy(event.target.value)}
                >
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="finance-form-field">
                <label
                  className="finance-field-label"
                  htmlFor="ai-default-split"
                >
                  Default split
                </label>
                <select
                  id="ai-default-split"
                  className="finance-select"
                  value={defaultSplitMode}
                  onChange={(event) =>
                    setDefaultSplitMode(event.target.value as DefaultSplitMode)
                  }
                >
                  <option value="all">
                    Equal among all ({members.length})
                  </option>
                  <option value="payer">Payer only</option>
                  <option value="custom">Custom members</option>
                </select>
              </div>

              {defaultSplitMode === "custom" && (
                <div className="finance-ai-custom-members">
                  {members.map((member) => {
                    const checked = customSplitMemberIds.includes(member.id);
                    return (
                      <label
                        key={member.id}
                        className={`finance-ai-member-chip ${
                          checked ? "is-checked" : ""
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleCustomSplitMember(member.id)}
                        />
                        <span>{member.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="finance-ai-review-toolbar">
              <p className="finance-ai-review-summary">
                <strong>
                  {selectedRows.length} of {rows.length} selected
                </strong>
                {skippedDuplicateCount > 0 && (
                  <span>
                    {" "}
                    · {skippedDuplicateCount} possible{" "}
                    {skippedDuplicateCount === 1 ? "duplicate" : "duplicates"}{" "}
                    skipped
                  </span>
                )}
              </p>
              <div className="finance-ai-review-quick-actions">
                <button
                  type="button"
                  className="finance-text-btn"
                  onClick={handleSelectAllValid}
                >
                  Select all
                </button>
                {duplicateCount > 0 && (
                  <button
                    type="button"
                    className="finance-text-btn"
                    onClick={handleUncheckDuplicates}
                  >
                    Uncheck duplicates
                  </button>
                )}
              </div>
            </div>

            {warnings.length > 0 && (
              <div className="finance-ai-warning-banner">
                {warnings.map((w) => (
                  <p key={w}>{w}</p>
                ))}
              </div>
            )}

            <div className="finance-ai-review-list">
              {rows.map((row) => {
                const effectivePayerId =
                  row.paidByMemberId ?? effectiveDefaultPaidBy;
                const canSelect =
                  row.currencyValid &&
                  row.amountMinor > 0 &&
                  row.fxRate !== null &&
                  row.fxRate > 0;
                const isForeign = row.currency !== baseCurrency;

                return (
                  <article
                    key={row.rowKey}
                    className={`finance-ai-row ${
                      row.selected ? "is-selected" : "is-unselected"
                    } ${row.isPossibleDuplicate ? "is-duplicate" : ""}`}
                  >
                    <div className="finance-ai-row-top">
                      <label className="finance-ai-row-check">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          disabled={!canSelect}
                          onChange={(event) =>
                            updateRow(row.rowKey, (current) => ({
                              ...current,
                              selected: event.target.checked,
                            }))
                          }
                          aria-label={`Select ${row.title || "expense"}`}
                        />
                      </label>

                      <input
                        className="finance-input finance-ai-title-input"
                        type="text"
                        value={row.title}
                        maxLength={120}
                        aria-label="Expense title"
                        onChange={(event) =>
                          updateRow(row.rowKey, (current) => ({
                            ...current,
                            title: event.target.value,
                          }))
                        }
                      />

                      <div className="finance-ai-converted">
                        <strong>
                          {row.baseAmountMinor !== null
                            ? formatMinorAmount(
                                row.baseAmountMinor,
                                baseCurrency,
                              )
                            : "-"}
                        </strong>
                        {isForeign && (
                          <span
                            className={`finance-ai-rate-badge is-${row.fxRateSource}`}
                          >
                            {formatRateSourceLabel(row.fxRateSource)}
                          </span>
                        )}
                      </div>
                    </div>

                    {row.isPossibleDuplicate && (
                      <div className="finance-ai-dup-badge">
                        Possible duplicate · {row.duplicateReason}
                      </div>
                    )}

                    {row.warning && (
                      <p className="finance-ai-row-warning">{row.warning}</p>
                    )}

                    <div className="finance-ai-row-fields">
                      <div className="finance-ai-field-group">
                        <span className="finance-ai-mini-label">Amount</span>
                        <div className="finance-ai-amount-pair">
                          <input
                            className="finance-input finance-ai-compact-input"
                            type="text"
                            inputMode="decimal"
                            aria-label="Original amount"
                            value={
                              amountDrafts[row.rowKey] ??
                              String(
                                row.currencyValid
                                  ? minorToMajor(row.amountMinor, row.currency)
                                  : row.amountMajor,
                              )
                            }
                            onChange={(event) =>
                              handleRowAmountChange(
                                row.rowKey,
                                event.target.value,
                              )
                            }
                          />
                          <select
                            className="finance-select finance-ai-compact-select"
                            aria-label="Currency"
                            value={row.currencyValid ? row.currency : ""}
                            onChange={(event) =>
                              handleRowCurrencyChange(
                                row.rowKey,
                                event.target.value,
                              )
                            }
                          >
                            {!row.currencyValid && (
                              <option value="">{row.currency}?</option>
                            )}
                            {SUPPORTED_CURRENCIES.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.code}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>

                      <div className="finance-ai-field-group">
                        <span className="finance-ai-mini-label">Date</span>
                        <input
                          className="finance-input finance-ai-compact-input"
                          type="date"
                          aria-label="Expense date"
                          value={row.date ?? ""}
                          onChange={(event) =>
                            updateRow(row.rowKey, (current) => ({
                              ...current,
                              date: event.target.value || null,
                            }))
                          }
                        />
                      </div>

                      <div className="finance-ai-field-group">
                        <span className="finance-ai-mini-label">Category</span>
                        <select
                          className="finance-select finance-ai-compact-select"
                          aria-label="Category"
                          value={row.category}
                          onChange={(event) =>
                            updateRow(row.rowKey, (current) => ({
                              ...current,
                              category: event.target.value as ImportableCategory,
                            }))
                          }
                        >
                          {IMPORTABLE_CATEGORIES.map((cat) => (
                            <option key={cat} value={cat}>
                              {cat}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="finance-ai-field-group">
                        <span className="finance-ai-mini-label">Paid by</span>
                        <select
                          className="finance-select finance-ai-compact-select"
                          aria-label="Paid by"
                          value={row.paidByMemberId ?? ""}
                          onChange={(event) =>
                            updateRow(row.rowKey, (current) => ({
                              ...current,
                              paidByMemberId: event.target.value || null,
                            }))
                          }
                        >
                          <option value="">
                            Default ({memberNameById.get(effectiveDefaultPaidBy) ?? "Member"})
                          </option>
                          {members.map((member) => (
                            <option key={member.id} value={member.id}>
                              {member.name}
                            </option>
                          ))}
                        </select>
                      </div>

                      {planDays.length > 0 && (
                        <div className="finance-ai-field-group">
                          <span className="finance-ai-mini-label">Plan day</span>
                          <select
                            className="finance-select finance-ai-compact-select"
                            aria-label="Plan day"
                            value={row.planDayId ?? ""}
                            onChange={(event) =>
                              updateRow(row.rowKey, (current) => ({
                                ...current,
                                planDayId: event.target.value || null,
                              }))
                            }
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

                      {isForeign && row.currencyValid && (
                        <div className="finance-ai-field-group">
                          <span className="finance-ai-mini-label">
                            Rate (1 {row.currency})
                          </span>
                          <input
                            className="finance-input finance-ai-compact-input"
                            type="text"
                            inputMode="decimal"
                            aria-label={`Exchange rate for ${row.currency}`}
                            value={rateDrafts[row.rowKey] ?? ""}
                            placeholder="0.0000"
                            onChange={(event) =>
                              handleRowManualRateChange(
                                row.rowKey,
                                event.target.value,
                              )
                            }
                          />
                        </div>
                      )}
                    </div>

                    <div className="finance-ai-row-meta">
                      <span>
                        Split: <strong>{formatRowSplitLabel(row, effectivePayerId)}</strong>
                        {row.splitMemberIds && (
                          <button
                            type="button"
                            className="finance-ai-reset-split"
                            onClick={() =>
                              updateRow(row.rowKey, (current) => ({
                                ...current,
                                splitMemberIds: null,
                              }))
                            }
                          >
                            Use default
                          </button>
                        )}
                      </span>
                      {row.notes && (
                        <span className="finance-ai-row-note">
                          Note: {row.notes}
                        </span>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>

            {importError && (
              <p className="finance-form-error" role="alert">
                {importError}
              </p>
            )}
          </div>
        )}

        <div className="finance-modal-footer finance-ai-footer">
          {step === 1 ? (
            <>
              <div className="finance-ai-footer-left">
                {rawText.trim() ? (
                  <button
                    type="button"
                    className="finance-secondary-btn"
                    onClick={() => {
                      setRawText("");
                      setParseError("");
                    }}
                  >
                    Clear
                  </button>
                ) : (
                  <button
                    type="button"
                    className="finance-secondary-btn"
                    onClick={onClose}
                  >
                    Cancel
                  </button>
                )}
              </div>
              <button
                type="button"
                className="finance-primary-btn"
                disabled={!rawText.trim()}
                onClick={handlePreviewExpenses}
              >
                Preview Expenses
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="finance-secondary-btn"
                disabled={importing}
                onClick={() => {
                  setImportError("");
                  setStep(1);
                }}
              >
                Back to JSON
              </button>
              <div className="finance-ai-footer-right">
                <span className="finance-ai-footer-total">
                  Total:{" "}
                  <strong>
                    {formatMinorAmount(selectedTotalBaseMinor, baseCurrency)}
                  </strong>
                </span>
                <button
                  type="button"
                  className="finance-primary-btn"
                  disabled={importing || selectedRows.length === 0}
                  onClick={() => void handleConfirmImport()}
                >
                  {importing
                    ? "Importing..."
                    : `Import ${selectedRows.length} ${
                        selectedRows.length === 1 ? "Expense" : "Expenses"
                      }`}
                </button>
              </div>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
