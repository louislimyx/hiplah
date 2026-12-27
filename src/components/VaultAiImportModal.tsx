"use client";

import { useEffect, useMemo, useState } from "react";
import {
  buildVaultEmailsPrompt,
  buildVaultScreenshotsPrompt,
  parseVaultImportText,
  type ParsedVaultImportRow,
} from "@/lib/vaultImport";
import { uploadVaultAttachment } from "@/lib/vaultClientUpload";
import {
  VAULT_CATEGORY_LABELS,
  formatVaultDateTime,
  type VaultBooking,
} from "@/lib/vault-types";

export type VaultAiImportModalProps = {
  open: boolean;
  vaultId: string;
  vaultTitle: string;
  country: string | null;
  startDate: string | null;
  endDate: string | null;
  existingBookings: VaultBooking[];
  onClose: () => void;
  onImported: (result: {
    updatedBookings: VaultBooking[];
    insertedBookings: VaultBooking[];
  }) => void;
};

export default function VaultAiImportModal({
  open,
  vaultId,
  vaultTitle,
  country,
  startDate,
  endDate,
  existingBookings,
  onClose,
  onImported,
}: VaultAiImportModalProps) {
  const [step, setStep] = useState<1 | 2>(1);
  const [promptMode, setPromptMode] = useState<"screenshots" | "emails">(
    "screenshots",
  );
  const [showFullPrompt, setShowFullPrompt] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rawText, setRawText] = useState("");
  const [parseError, setParseError] = useState("");
  const [warnings, setWarnings] = useState<string[]>([]);
  const [rows, setRows] = useState<ParsedVaultImportRow[]>([]);
  const [rowFiles, setRowFiles] = useState<Record<string, File[]>>({});
  const [updateExistingByRowKey, setUpdateExistingByRowKey] = useState<
    Record<string, string>
  >({});
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !importing) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [importing, onClose, open]);

  const prompt = useMemo(() => {
    const context = { vaultTitle, country, startDate, endDate };
    return promptMode === "screenshots"
      ? buildVaultScreenshotsPrompt(context)
      : buildVaultEmailsPrompt(context);
  }, [country, endDate, promptMode, startDate, vaultTitle]);

  const selectedRows = useMemo(
    () => rows.filter((row) => row.selected),
    [rows],
  );

  async function handleCopyPrompt() {
    try {
      await navigator.clipboard.writeText(prompt);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  function handleParse() {
    setParseError("");
    const result = parseVaultImportText(rawText, existingBookings);
    if (!result.ok) {
      setParseError(result.error);
      return;
    }
    setRows(result.rows);
    setWarnings(result.warnings);
    setRowFiles({});
    setUpdateExistingByRowKey({});
    setImportError("");
    setStep(2);
  }

  function toggleUpdateExisting(row: ParsedVaultImportRow) {
    if (!row.duplicateBookingId) return;
    const isCurrentlyUpdating = Boolean(updateExistingByRowKey[row.rowKey]);
    if (isCurrentlyUpdating) {
      setUpdateExistingByRowKey((curr) => {
        const next = { ...curr };
        delete next[row.rowKey];
        return next;
      });
      setRows((curr) =>
        curr.map((r) =>
          r.rowKey === row.rowKey ? { ...r, selected: false } : r,
        ),
      );
    } else {
      setUpdateExistingByRowKey((curr) => ({
        ...curr,
        [row.rowKey]: row.duplicateBookingId!,
      }));
      setRows((curr) =>
        curr.map((r) =>
          r.rowKey === row.rowKey ? { ...r, selected: true } : r,
        ),
      );
    }
  }

  function toggleRow(rowKey: string) {
    setRows((current) =>
      current.map((row) =>
        row.rowKey === rowKey ? { ...row, selected: !row.selected } : row,
      ),
    );
  }

  function handleAttachFilesToRow(rowKey: string, files: File[]) {
    if (files.length === 0) return;
    setRowFiles((current) => ({
      ...current,
      [rowKey]: [...(current[rowKey] ?? []), ...files].slice(0, 5),
    }));
  }

  async function handleImport() {
    if (importing || selectedRows.length === 0) return;
    setImporting(true);
    setImportError("");
    try {
      const updateExistingIds: Record<number, string> = {};
      selectedRows.forEach((row, idx) => {
        const existingId = updateExistingByRowKey[row.rowKey];
        if (existingId) {
          updateExistingIds[idx] = existingId;
        }
      });

      const response = await fetch(`/api/vault/${vaultId}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          updateExistingIds,
          bookings: selectedRows.map((row) => ({
            category: row.category,
            status: row.status,
            visibility: "personal",
            title: row.title,
            provider: row.provider,
            confirmation_code: row.confirmation_code,
            start_at: row.start_at,
            end_at: row.end_at,
            timezone: row.timezone,
            end_timezone: row.end_timezone,
            all_day: row.all_day,
            location_name: row.location_name,
            address: row.address,
            local_address: row.local_address,
            map_url: row.map_url,
            free_cancel_until: row.free_cancel_until,
            amount_minor: row.amount_minor,
            currency: row.currency,
            details_json: row.details_json,
            notes: row.notes,
          })),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        bookings?: VaultBooking[];
        updatedBookings?: VaultBooking[];
        insertedBookings?: VaultBooking[];
        error?: string;
      };
      if (!response.ok || !payload.bookings) {
        throw new Error(payload.error ?? "Unable to import bookings.");
      }

      const updatedIdSet = new Set(
        (payload.updatedBookings ?? []).map((b) => b.id),
      );

      // Upload any original PDFs/images attached to individual reviewed rows
      const hydratedUpdated: VaultBooking[] = [];
      const hydratedInserted: VaultBooking[] = [];
      for (let i = 0; i < payload.bookings.length; i += 1) {
        let booking = payload.bookings[i];
        const sourceRow = selectedRows[i];
        const files = sourceRow ? rowFiles[sourceRow.rowKey] ?? [] : [];
        if (files.length > 0) {
          const uploaded = [];
          for (const [idx, file] of files.entries()) {
            const att = await uploadVaultAttachment({
              vaultId,
              bookingId: booking.id,
              file,
              isPrimary: idx === 0 && booking.attachments.length === 0,
            });
            uploaded.push(att);
          }
          booking = {
            ...booking,
            attachments: [...booking.attachments, ...uploaded],
          };
        }
        if (updatedIdSet.has(booking.id)) {
          hydratedUpdated.push(booking);
        } else {
          hydratedInserted.push(booking);
        }
      }

      setRawText("");
      setRows([]);
      setWarnings([]);
      setRowFiles({});
      setUpdateExistingByRowKey({});
      setStep(1);
      onImported({
        updatedBookings: hydratedUpdated,
        insertedBookings: hydratedInserted,
      });
      onClose();
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : "Unable to import bookings.",
      );
    } finally {
      setImporting(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="plan-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !importing) onClose();
      }}
    >
      <section
        className="plan-modal vault-ai-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vault-ai-title"
      >
        <div className="plan-modal-header">
          <div>
            <p className="plan-kicker">BRING YOUR OWN AI</p>
            <h2 id="vault-ai-title">
              {step === 1
                ? "Import bookings from AI"
                : `Review ${rows.length} parsed ${
                    rows.length === 1 ? "booking" : "bookings"
                  }`}
            </h2>
          </div>
          <button
            type="button"
            className="plan-icon-button"
            disabled={importing}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        {step === 1 ? (
          <div className="vault-form-body">
            <p className="vault-hint">
              No inbox access required. Copy this prompt into ChatGPT, Gemini,
              or Claude along with your confirmation screenshots, PDFs, or email
              text, then paste the JSON reply below.
            </p>

            <div className="vault-visibility-toggle" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={promptMode === "screenshots"}
                className={promptMode === "screenshots" ? "is-active" : ""}
                onClick={() => setPromptMode("screenshots")}
              >
                Screenshots & PDFs
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={promptMode === "emails"}
                className={promptMode === "emails" ? "is-active" : ""}
                onClick={() => setPromptMode("emails")}
              >
                Emails & text
              </button>
            </div>

            <div className="vault-prompt-box">
              <div className="vault-prompt-actions">
                <button
                  type="button"
                  className="plan-primary-button"
                  onClick={handleCopyPrompt}
                >
                  {copied ? "Prompt copied ✓" : "Copy prompt"}
                </button>
                <button
                  type="button"
                  className="plan-secondary-button"
                  onClick={() => setShowFullPrompt((v) => !v)}
                >
                  {showFullPrompt ? "Hide prompt" : "View prompt"}
                </button>
              </div>
              {showFullPrompt && (
                <pre className="vault-prompt-preview">{prompt}</pre>
              )}
            </div>

            <label className="vault-field">
              <span>Paste AI JSON reply</span>
              <textarea
                rows={7}
                placeholder='{"bookings": [...]}'
                value={rawText}
                onChange={(e) => setRawText(e.target.value)}
              />
            </label>

            {parseError && (
              <p className="plan-error" role="alert">
                {parseError}
              </p>
            )}

            <div className="vault-modal-actions">
              <button
                type="button"
                className="plan-secondary-button"
                onClick={onClose}
              >
                Cancel
              </button>
              <button
                type="button"
                className="plan-primary-button"
                onClick={handleParse}
              >
                Preview Bookings
              </button>
            </div>
          </div>
        ) : (
          <div className="vault-form-body">
            {warnings.length > 0 && (
              <div className="vault-warning-box">
                {warnings.map((w, idx) => (
                  <p key={idx}>{w}</p>
                ))}
              </div>
            )}

            <ul className="vault-import-review-list">
              {rows.map((row) => {
                const attached = rowFiles[row.rowKey] ?? [];
                return (
                  <li
                    key={row.rowKey}
                    className={`vault-import-review-item ${
                      row.selected ? "is-selected" : ""
                    }`}
                  >
                    <div className="vault-import-review-top">
                      <label className="vault-checkbox-label">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={() => toggleRow(row.rowKey)}
                        />
                        <strong>{row.title}</strong>
                      </label>
                      <span className="vault-badge vault-badge-category">
                        {VAULT_CATEGORY_LABELS[row.category]}
                      </span>
                    </div>

                    <p className="vault-import-review-meta">
                      {row.confirmation_code
                        ? `Ref: ${row.confirmation_code}`
                        : "No confirmation code"}
                      {row.start_at
                        ? ` · ${formatVaultDateTime(row.start_at, row.timezone, {
                            allDay: row.all_day,
                          })}`
                        : ""}
                      {row.provider ? ` · ${row.provider}` : ""}
                    </p>

                    {row.isPossibleDuplicate && row.duplicateReason && (
                      <div className="vault-dup-action-row">
                        <p className="vault-dup-flag">
                          {row.duplicateReason}
                        </p>
                        {row.duplicateBookingId && (
                          <button
                            type="button"
                            className={`vault-small-btn ${
                              updateExistingByRowKey[row.rowKey]
                                ? "plan-primary-button"
                                : "plan-secondary-button"
                            }`}
                            onClick={() => toggleUpdateExisting(row)}
                          >
                            {updateExistingByRowKey[row.rowKey]
                              ? "Will update existing ✓"
                              : "Update existing"}
                          </button>
                        )}
                      </div>
                    )}

                    {row.warning && (
                      <p className="vault-hint">{row.warning}</p>
                    )}

                    <div className="vault-import-attach-row">
                      <label className="plan-secondary-button vault-small-btn vault-file-label">
                        + Attach PDF / image
                        <input
                          type="file"
                          accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif"
                          multiple
                          hidden
                          onChange={(e) => {
                            const files = Array.from(e.target.files ?? []);
                            e.target.value = "";
                            handleAttachFilesToRow(row.rowKey, files);
                          }}
                        />
                      </label>
                      {attached.length > 0 && (
                        <span className="vault-hint">
                          {attached.length}{" "}
                          {attached.length === 1 ? "file" : "files"} attached
                        </span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {importError && (
              <p className="plan-error" role="alert">
                {importError}
              </p>
            )}

            <div className="vault-modal-actions">
              <button
                type="button"
                className="plan-secondary-button"
                disabled={importing}
                onClick={() => setStep(1)}
              >
                Back
              </button>
              <button
                type="button"
                className="plan-primary-button"
                disabled={importing || selectedRows.length === 0}
                onClick={handleImport}
              >
                {importing
                  ? "Importing..."
                  : `Import ${selectedRows.length} ${
                      selectedRows.length === 1 ? "Booking" : "Bookings"
                    }`}
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
