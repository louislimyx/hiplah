"use client";

import { useEffect, useState } from "react";
import {
  buildVaultEmailsPrompt,
  parseVaultImportText,
  type ParsedVaultImportRow,
} from "@/lib/vaultImport";
import {
  VAULT_CATEGORIES,
  VAULT_CATEGORY_LABELS,
  bookingHasEmail,
  formatVaultDateTime,
  type VaultBooking,
  type VaultBookingCategory,
} from "@/lib/vault-types";

function toLocalDatetimeInput(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours(),
  )}:${pad(d.getMinutes())}`;
}

function toImportPayloadRow(row: ParsedVaultImportRow) {
  return {
    category: row.category,
    status: row.status,
    visibility: "personal" as const,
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
  };
}

export default function VaultReviewModal({
  booking,
  vaultId,
  vaultTitle,
  country,
  startDate,
  endDate,
  existingBookings,
  onClose,
  onSaved,
}: {
  booking: VaultBooking | null;
  vaultId: string;
  vaultTitle: string;
  country: string | null;
  startDate: string | null;
  endDate: string | null;
  existingBookings: VaultBooking[];
  onClose: () => void;
  onSaved: (result: {
    updatedBooking: VaultBooking;
    insertedBookings: VaultBooking[];
    toast: string;
  }) => void;
}) {
  const [title, setTitle] = useState(booking?.title ?? "");
  const [category, setCategory] = useState<VaultBookingCategory>(
    booking?.category ?? "other",
  );
  const [confirmationCode, setConfirmationCode] = useState(
    booking?.confirmation_code ?? "",
  );
  const [startAtLocal, setStartAtLocal] = useState(
    toLocalDatetimeInput(booking?.start_at ?? null),
  );
  const [locationName, setLocationName] = useState(
    booking?.location_name ?? booking?.address ?? "",
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  // Inline collapsible external AI section
  const [aiOpen, setAiOpen] = useState(false);
  const [copyingPrompt, setCopyingPrompt] = useState(false);
  const [promptCopied, setPromptCopied] = useState(false);
  const [aiJson, setAiJson] = useState("");
  const [aiError, setAiError] = useState("");
  const [aiApplying, setAiApplying] = useState(false);
  const [multiLegRows, setMultiLegRows] = useState<ParsedVaultImportRow[] | null>(
    null,
  );

  useEffect(() => {
    if (!booking) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving && !aiApplying) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [aiApplying, booking, onClose, saving]);

  if (!booking) return null;

  const currentBooking = booking;
  const hasEmail = bookingHasEmail(currentBooking);

  async function handleConfirmQuickEdit() {
    if (saving || aiApplying) return;
    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setError("Title is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      const startIso = startAtLocal
        ? new Date(startAtLocal).toISOString()
        : currentBooking.start_at;

      const response = await fetch(
        `/api/vault/${vaultId}/bookings/${currentBooking.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            category,
            status: "confirmed",
            visibility: currentBooking.visibility,
            title: trimmedTitle,
            provider: currentBooking.provider,
            confirmation_code: confirmationCode.trim() || null,
            start_at: startIso,
            end_at: currentBooking.end_at,
            timezone: currentBooking.timezone,
            end_timezone: currentBooking.end_timezone,
            all_day: currentBooking.all_day,
            location_name: locationName.trim() || null,
            address: currentBooking.address,
            local_address: currentBooking.local_address,
            map_url: currentBooking.map_url,
            free_cancel_until: currentBooking.free_cancel_until,
            amount_minor: currentBooking.amount_minor,
            currency: currentBooking.currency,
            details_json: currentBooking.details_json,
            notes: currentBooking.notes,
          }),
        },
      );
      const data = (await response.json().catch(() => ({}))) as {
        booking?: VaultBooking;
        error?: string;
      };
      if (!response.ok || !data.booking) {
        throw new Error(data.error ?? "Unable to confirm booking.");
      }
      onSaved({
        updatedBooking: data.booking,
        insertedBookings: [],
        toast: "Booking confirmed",
      });
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to confirm booking.",
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleCopyEmailAndPrompt() {
    if (copyingPrompt) return;
    setCopyingPrompt(true);
    setAiError("");
    try {
      let emailText = currentBooking.email_text_body?.trim() ?? "";
      if (!emailText && hasEmail) {
        const res = await fetch(
          `/api/vault/${vaultId}/bookings/${currentBooking.id}/email`,
          { cache: "no-store" },
        );
        if (res.ok) {
          const data = (await res.json().catch(() => ({}))) as {
            email_text_body?: string | null;
          };
          emailText = data.email_text_body?.trim() ?? "";
        }
      }

      const prompt = buildVaultEmailsPrompt({
        vaultTitle,
        country,
        startDate,
        endDate,
      });
      const combined = emailText
        ? `${prompt}\n\n---\nForwarded email:\nSubject: ${
            currentBooking.source_email_subject || currentBooking.title
          }\n\n${emailText}`
        : prompt;

      await navigator.clipboard.writeText(combined);
      setPromptCopied(true);
      window.setTimeout(() => setPromptCopied(false), 2400);
    } catch {
      setAiError("Unable to copy prompt and email text.");
    } finally {
      setCopyingPrompt(false);
    }
  }

  async function submitAiRows(rowsToApply: ParsedVaultImportRow[]) {
    if (aiApplying || rowsToApply.length === 0) return;
    setAiApplying(true);
    setAiError("");
    try {
      const response = await fetch(`/api/vault/${vaultId}/import`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetBookingId: currentBooking.id,
          allowDuplicates: true,
          bookings: rowsToApply.map(toImportPayloadRow),
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        updatedBookings?: VaultBooking[];
        insertedBookings?: VaultBooking[];
        error?: string;
      };
      if (!response.ok || !payload.updatedBookings?.[0]) {
        throw new Error(payload.error ?? "Unable to apply parsed booking.");
      }

      const updatedBooking = payload.updatedBookings[0];
      const insertedBookings = payload.insertedBookings ?? [];
      setAiJson("");
      setMultiLegRows(null);
      onSaved({
        updatedBooking,
        insertedBookings,
        toast:
          insertedBookings.length > 0
            ? `Booking updated + added ${insertedBookings.length} more`
            : "Booking updated",
      });
      onClose();
    } catch (err) {
      setAiError(
        err instanceof Error ? err.message : "Unable to apply parsed booking.",
      );
    } finally {
      setAiApplying(false);
    }
  }

  function handleApplyAiClick() {
    setAiError("");
    const result = parseVaultImportText(aiJson, existingBookings);
    if (!result.ok) {
      setAiError(result.error);
      return;
    }
    if (result.rows.length > 1) {
      setMultiLegRows(result.rows);
      return;
    }
    void submitAiRows(result.rows);
  }

  return (
    <div
      className="plan-modal-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !saving && !aiApplying) {
          onClose();
        }
      }}
    >
      <section
        className="plan-modal vault-ai-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vault-review-title"
      >
        <div className="plan-modal-header">
          <div>
            <p className="plan-kicker">REVIEW BOOKING</p>
            <h2 id="vault-review-title">{currentBooking.title}</h2>
          </div>
          <button
            type="button"
            className="plan-icon-button"
            disabled={saving || aiApplying}
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="vault-form-body">
          <div className="vault-review-quick-grid">
            <label className="vault-field">
              <span>Title</span>
              <input
                type="text"
                maxLength={180}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <div className="vault-form-row-2">
              <label className="vault-field">
                <span>Category</span>
                <select
                  value={category}
                  onChange={(e) =>
                    setCategory(e.target.value as VaultBookingCategory)
                  }
                >
                  {VAULT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {VAULT_CATEGORY_LABELS[cat]}
                    </option>
                  ))}
                </select>
              </label>

              <label className="vault-field">
                <span>PNR / Reference</span>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="e.g. 5X2Z4P"
                  value={confirmationCode}
                  onChange={(e) => setConfirmationCode(e.target.value)}
                />
              </label>
            </div>

            <div className="vault-form-row-2">
              <label className="vault-field">
                <span>Date & Time</span>
                <input
                  type="datetime-local"
                  value={startAtLocal}
                  onChange={(e) => setStartAtLocal(e.target.value)}
                />
              </label>

              <label className="vault-field">
                <span>Location</span>
                <input
                  type="text"
                  maxLength={160}
                  placeholder="Airport, hotel, or address"
                  value={locationName}
                  onChange={(e) => setLocationName(e.target.value)}
                />
              </label>
            </div>
          </div>

          {error && (
            <p className="plan-error" role="alert">
              {error}
            </p>
          )}

          <div className="vault-modal-actions">
            <button
              type="button"
              className="plan-primary-button"
              disabled={saving || aiApplying}
              onClick={() => void handleConfirmQuickEdit()}
            >
              {saving ? "Confirming..." : "Confirm booking"}
            </button>
          </div>

          <div className="vault-review-ai-box">
            <button
              type="button"
              className="unified-share-single-toggle"
              aria-expanded={aiOpen}
              onClick={() => setAiOpen((open) => !open)}
            >
              <span>Fill using external AI</span>
              <span>{aiOpen ? "-" : "+"}</span>
            </button>

            {aiOpen && (
              <div className="vault-review-ai-body">
                <p className="vault-hint">
                  1. Copy the prompt and email into ChatGPT, Gemini, or Claude.
                  2. Paste the JSON reply below to update this booking in place
                  (all tickets and PDFs stay attached).
                </p>

                <div className="vault-prompt-actions">
                  <button
                    type="button"
                    className="plan-secondary-button"
                    disabled={copyingPrompt || aiApplying}
                    onClick={() => void handleCopyEmailAndPrompt()}
                  >
                    {copyingPrompt
                      ? "Preparing..."
                      : promptCopied
                        ? "Copied ✓"
                        : "Copy email + AI prompt"}
                  </button>
                </div>

                <label className="vault-field">
                  <span>Paste AI JSON reply</span>
                  <textarea
                    rows={5}
                    placeholder='{"bookings": [...]}'
                    value={aiJson}
                    onChange={(e) => {
                      setAiJson(e.target.value);
                      setMultiLegRows(null);
                    }}
                  />
                </label>

                {multiLegRows && multiLegRows.length > 1 && (
                  <div className="vault-warning-box">
                    <p>
                      <strong>
                        Updates this booking + adds {multiLegRows.length - 1}{" "}
                        additional{" "}
                        {multiLegRows.length - 1 === 1 ? "booking" : "bookings"}
                      </strong>
                    </p>
                    <ul className="vault-review-multileg-list">
                      {multiLegRows.map((row, idx) => (
                        <li key={row.rowKey}>
                          <span>
                            {idx === 0 ? "Updates this card:" : "Adds new card:"}
                          </span>{" "}
                          <strong>{row.title}</strong>
                          {row.start_at
                            ? ` · ${formatVaultDateTime(
                                row.start_at,
                                row.timezone,
                                { allDay: row.all_day },
                              )}`
                            : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {aiError && (
                  <p className="plan-error" role="alert">
                    {aiError}
                  </p>
                )}

                <div className="vault-modal-actions">
                  {multiLegRows && multiLegRows.length > 1 ? (
                    <>
                      <button
                        type="button"
                        className="plan-secondary-button"
                        disabled={aiApplying}
                        onClick={() => setMultiLegRows(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="plan-primary-button"
                        disabled={aiApplying}
                        onClick={() => void submitAiRows(multiLegRows)}
                      >
                        {aiApplying ? "Applying..." : "Confirm & apply"}
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="plan-primary-button"
                      disabled={aiApplying || !aiJson.trim()}
                      onClick={handleApplyAiClick}
                    >
                      {aiApplying ? "Applying..." : "Apply to this booking"}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
