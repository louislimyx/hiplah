"use client";

import { useEffect, useRef, useState } from "react";
import { formatMinorAmount } from "@/lib/financeMath";
import { MAX_VAULT_ATTACHMENTS_PER_BOOKING, formatBytes } from "@/lib/quotas";
import { uploadVaultAttachment } from "@/lib/vaultClientUpload";
import {
  VAULT_CATEGORY_LABELS,
  VAULT_STATUS_LABELS,
  buildVaultMapLink,
  formatFreeCancelCountdown,
  formatVaultDateTime,
  type VaultAttachment,
  type VaultBooking,
  type VaultBookingVisibility,
} from "@/lib/vault-types";

function formatDetailKey(key: string): string {
  return key
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export default function VaultBookingDrawer({
  vaultId,
  booking,
  linkedPlanId,
  linkedFinanceId,
  onClose,
  onEdit,
  onDelete,
  onOpenDriverCard,
  onOpenTicketViewer,
  onOpenEmail,
  onOpenAiImport,
  onPushToPlan,
  onPushToFinance,
  onBookingUpdated,
}: {
  vaultId: string;
  booking: VaultBooking | null;
  linkedPlanId: string | null;
  linkedFinanceId: string | null;
  onClose: () => void;
  onEdit: (booking: VaultBooking) => void;
  onDelete: (booking: VaultBooking) => void;
  onOpenDriverCard: (booking: VaultBooking) => void;
  onOpenTicketViewer: (booking: VaultBooking, attachmentId?: string) => void;
  onOpenEmail?: (booking: VaultBooking) => void;
  onOpenAiImport?: () => void;
  onPushToPlan: (booking: VaultBooking) => void;
  onPushToFinance: (booking: VaultBooking) => void;
  onBookingUpdated: (updated: VaultBooking) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);
  const [copiedEmailText, setCopiedEmailText] = useState(false);
  const [markingReviewed, setMarkingReviewed] = useState(false);
  const [togglingVisibility, setTogglingVisibility] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState("");
  const [busyAttachmentId, setBusyAttachmentId] = useState<string | null>(null);

  useEffect(() => {
    if (!booking) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [booking, onClose]);

  if (!booking) return null;

  const startLabel = formatVaultDateTime(booking.start_at, booking.timezone, {
    allDay: booking.all_day,
    includeYear: true,
  });
  const endLabel = booking.end_at
    ? formatVaultDateTime(
        booking.end_at,
        booking.end_timezone ?? booking.timezone,
        { allDay: booking.all_day, includeYear: true },
      )
    : "";
  const freeCancel =
    booking.status !== "cancelled"
      ? formatFreeCancelCountdown(booking.free_cancel_until, booking.timezone)
      : null;
  const mapLink = buildVaultMapLink(booking);
  const detailEntries = Object.entries(booking.details_json).filter(
    ([, v]) => typeof v === "string" && v.trim().length > 0,
  );
  const costLabel =
    booking.amount_minor !== null && booking.currency
      ? formatMinorAmount(booking.amount_minor, booking.currency)
      : null;
  const canAddMoreFiles =
    booking.attachments.length < MAX_VAULT_ATTACHMENTS_PER_BOOKING;

  async function handleCopyCode() {
    if (!booking?.confirmation_code) return;
    try {
      await navigator.clipboard.writeText(booking.confirmation_code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function handleCopyEmailText() {
    const text = booking?.email_text_body?.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedEmailText(true);
      window.setTimeout(() => setCopiedEmailText(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function handleMarkReviewed() {
    if (!booking || markingReviewed) return;
    setMarkingReviewed(true);
    try {
      const response = await fetch(
        `/api/vault/${vaultId}/bookings/${booking.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ needs_review: false }),
        },
      );
      if (response.ok) {
        const data = (await response.json()) as { booking: VaultBooking };
        onBookingUpdated(data.booking);
      }
    } finally {
      setMarkingReviewed(false);
    }
  }

  async function handleVisibilityChange(nextVisibility: VaultBookingVisibility) {
    if (!booking || togglingVisibility || booking.visibility === nextVisibility) {
      return;
    }
    setTogglingVisibility(true);
    try {
      const response = await fetch(
        `/api/vault/${vaultId}/bookings/${booking.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ visibility: nextVisibility }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        booking?: VaultBooking;
      };
      if (response.ok && payload.booking) {
        onBookingUpdated(payload.booking);
      }
    } finally {
      setTogglingVisibility(false);
    }
  }

  async function handleFileSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (!booking || files.length === 0) return;

    setUploading(true);
    setUploadError("");
    let currentBooking = booking;
    try {
      for (const file of files) {
        if (currentBooking.attachments.length >= MAX_VAULT_ATTACHMENTS_PER_BOOKING) {
          throw new Error(
            `Each booking can hold up to ${MAX_VAULT_ATTACHMENTS_PER_BOOKING} files.`,
          );
        }
        const added: VaultAttachment = await uploadVaultAttachment({
          vaultId,
          bookingId: currentBooking.id,
          file,
          isPrimary: currentBooking.attachments.length === 0,
        });
        currentBooking = {
          ...currentBooking,
          attachments: [...currentBooking.attachments, added],
        };
        onBookingUpdated(currentBooking);
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : "Unable to upload file.",
      );
    } finally {
      setUploading(false);
    }
  }

  async function handleSetPrimary(attachmentId: string) {
    if (!booking || busyAttachmentId) return;
    setBusyAttachmentId(attachmentId);
    try {
      const res = await fetch(
        `/api/vault/${vaultId}/bookings/${booking.id}/attachments/${attachmentId}`,
        { method: "PATCH" },
      );
      if (res.ok) {
        onBookingUpdated({
          ...booking,
          attachments: booking.attachments.map((att) => ({
            ...att,
            is_primary: att.id === attachmentId,
          })),
        });
      }
    } finally {
      setBusyAttachmentId(null);
    }
  }

  async function handleDeleteAttachment(attachmentId: string) {
    if (!booking || busyAttachmentId) return;
    setBusyAttachmentId(attachmentId);
    try {
      const res = await fetch(
        `/api/vault/${vaultId}/bookings/${booking.id}/attachments/${attachmentId}`,
        { method: "DELETE" },
      );
      if (res.ok) {
        const remaining = booking.attachments.filter(
          (att) => att.id !== attachmentId,
        );
        if (remaining.length > 0 && !remaining.some((a) => a.is_primary)) {
          remaining[0] = { ...remaining[0], is_primary: true };
        }
        onBookingUpdated({ ...booking, attachments: remaining });
      }
    } finally {
      setBusyAttachmentId(null);
    }
  }

  return (
    <div
      className="vault-drawer-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <aside
        className="vault-drawer"
        role="dialog"
        aria-modal="true"
        aria-labelledby="vault-drawer-title"
      >
        <header className="vault-drawer-header">
          <div>
            <p className="plan-kicker">
              {VAULT_CATEGORY_LABELS[booking.category].toUpperCase()} ·{" "}
              {VAULT_STATUS_LABELS[booking.status].toUpperCase()}
            </p>
            <h2 id="vault-drawer-title">{booking.title}</h2>
            {booking.provider && (
              <p className="vault-drawer-provider">{booking.provider}</p>
            )}
          </div>
          <button
            type="button"
            className="plan-icon-button"
            onClick={onClose}
          >
            Close
          </button>
        </header>

        <div className="vault-drawer-body">
          {booking.needs_review && (
            <div className="vault-review-banner">
              <div>
                <strong>Forwarded email draft</strong>
                <p>
                  Review the date, PNR, or category when ready, or mark it
                  reviewed as-is.
                </p>
              </div>
              <button
                type="button"
                className="plan-secondary-button"
                disabled={markingReviewed}
                onClick={() => void handleMarkReviewed()}
              >
                {markingReviewed ? "Saving..." : "Mark reviewed"}
              </button>
            </div>
          )}

          {(booking.email_html_snapshot || booking.email_text_body) && (
            <div className="vault-drawer-section">
              <span className="vault-section-kicker">FORWARDED EMAIL</span>
              {booking.source_email_subject && (
                <p className="vault-drawer-line">
                  <strong>Subject:</strong> {booking.source_email_subject}
                </p>
              )}
              {booking.source_email_from && (
                <p className="vault-drawer-line">
                  <strong>From:</strong> {booking.source_email_from}
                </p>
              )}
              <div className="vault-email-drawer-actions">
                {onOpenEmail && (
                  <button
                    type="button"
                    className="plan-secondary-button"
                    onClick={() => onOpenEmail(booking)}
                  >
                    View original email
                  </button>
                )}
                {booking.email_text_body && (
                  <button
                    type="button"
                    className="plan-secondary-button"
                    onClick={() => void handleCopyEmailText()}
                  >
                    {copiedEmailText ? "Copied text ✓" : "Copy text for AI"}
                  </button>
                )}
                {onOpenAiImport && (
                  <button
                    type="button"
                    className="plan-secondary-button"
                    onClick={onOpenAiImport}
                  >
                    Open AI Import
                  </button>
                )}
              </div>
            </div>
          )}

          {booking.confirmation_code && (
            <div className="vault-pnr-bar">
              <div className="vault-pnr-copy-group">
                <span className="vault-pnr-label">CONF / PNR</span>
                <code className="vault-pnr-code">
                  {booking.confirmation_code}
                </code>
              </div>
              <button
                type="button"
                className={`vault-pnr-copy-btn ${copied ? "is-copied" : ""}`}
                onClick={handleCopyCode}
              >
                {copied ? "Copied ✓" : "Copy"}
              </button>
            </div>
          )}

          <div className="vault-drawer-section">
            <span className="vault-section-kicker">PRIVACY</span>
            <div className="vault-visibility-toggle" role="group" aria-label="Booking privacy">
              <button
                type="button"
                disabled={togglingVisibility}
                className={booking.visibility === "personal" ? "is-active" : ""}
                onClick={() => handleVisibilityChange("personal")}
              >
                Personal (Only me)
              </button>
              <button
                type="button"
                disabled={togglingVisibility}
                className={booking.visibility === "shared" ? "is-active" : ""}
                onClick={() => handleVisibilityChange("shared")}
              >
                Shared (Companions)
              </button>
            </div>
          </div>

          <div className="vault-drawer-section">
            <span className="vault-section-kicker">SCHEDULE & LOCATION</span>
            {startLabel && (
              <p className="vault-drawer-line">
                <strong>Start:</strong> {startLabel}
              </p>
            )}
            {endLabel && (
              <p className="vault-drawer-line">
                <strong>End:</strong> {endLabel}
              </p>
            )}
            {freeCancel && (
              <p
                className={`vault-free-cancel-pill ${
                  freeCancel.urgent ? "is-urgent" : ""
                }`}
              >
                {freeCancel.label}
              </p>
            )}
            {booking.location_name && (
              <p className="vault-drawer-line">
                <strong>Place:</strong> {booking.location_name}
              </p>
            )}
            {booking.address && (
              <p className="vault-drawer-line">
                <strong>Address:</strong> {booking.address}
              </p>
            )}
            {booking.local_address && (
              <p className="vault-drawer-line">
                <strong>Local address:</strong> {booking.local_address}
              </p>
            )}
            {costLabel && (
              <p className="vault-drawer-line">
                <strong>Total cost:</strong> {costLabel}
              </p>
            )}

            <div className="vault-drawer-quick-links">
              {(booking.local_address || booking.address) && (
                <button
                  type="button"
                  className="plan-secondary-button"
                  onClick={() => onOpenDriverCard(booking)}
                >
                  Show to Driver
                </button>
              )}
              {mapLink && (
                <a
                  href={mapLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="plan-secondary-button"
                >
                  Open Map ↗
                </a>
              )}
            </div>
          </div>

          {detailEntries.length > 0 && (
            <div className="vault-drawer-section">
              <span className="vault-section-kicker">BOOKING DETAILS</span>
              <dl className="vault-details-dl">
                {detailEntries.map(([key, value]) => (
                  <div key={key} className="vault-details-row">
                    <dt>{formatDetailKey(key)}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}

          {booking.notes && (
            <div className="vault-drawer-section">
              <span className="vault-section-kicker">NOTES</span>
              <p className="vault-drawer-notes">{booking.notes}</p>
            </div>
          )}

          <div className="vault-drawer-section">
            <span className="vault-section-kicker">SUITE ACTIONS</span>
            <div className="vault-drawer-quick-links">
              {linkedPlanId ? (
                booking.pushed_plan_stop_id ? (
                  <a
                    href={`/dashboard/plans/${linkedPlanId}`}
                    className="plan-secondary-button vault-small-btn"
                  >
                    In Plan ✓ (Open ↗)
                  </a>
                ) : (
                  <button
                    type="button"
                    className="plan-secondary-button vault-small-btn"
                    onClick={() => onPushToPlan(booking)}
                  >
                    Push to Plan
                  </button>
                )
              ) : (
                <span className="vault-hint">
                  Link a Plan in Settings to push schedule anchors.
                </span>
              )}

              {linkedFinanceId ? (
                booking.pushed_finance_entry_id ? (
                  <a
                    href={`/dashboard/finance/${linkedFinanceId}`}
                    className="plan-secondary-button vault-small-btn"
                  >
                    In Finance ✓ (Open ↗)
                  </a>
                ) : (
                  <button
                    type="button"
                    className="plan-secondary-button vault-small-btn"
                    onClick={() => onPushToFinance(booking)}
                  >
                    Push to Finance
                  </button>
                )
              ) : (
                <span className="vault-hint">
                  Link an Expense Tracker in Settings to push costs.
                </span>
              )}
            </div>
          </div>

          <div className="vault-drawer-section">
            <div className="vault-drawer-section-head">
              <span className="vault-section-kicker">
                ORIGINAL TICKETS & PDFS ({booking.attachments.length}/
                {MAX_VAULT_ATTACHMENTS_PER_BOOKING})
              </span>
              {canAddMoreFiles && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif"
                    multiple
                    hidden
                    onChange={handleFileSelect}
                  />
                  <button
                    type="button"
                    className="plan-secondary-button vault-small-btn"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {uploading ? "Uploading..." : "+ Add file"}
                  </button>
                </>
              )}
            </div>

            {uploadError && (
              <p className="plan-error" role="alert">
                {uploadError}
              </p>
            )}

            {booking.attachments.length === 0 ? (
              <p className="vault-hint">
                Attach the original PDF confirmation or barcode screenshot so it
                is always one tap away.
              </p>
            ) : (
              <ul className="vault-attachment-list">
                {booking.attachments.map((att) => (
                  <li key={att.id} className="vault-attachment-item">
                    <div className="vault-attachment-info">
                      <strong>{att.original_filename}</strong>
                      <span>
                        {att.mime_type === "application/pdf" ? "PDF" : "Image"} ·{" "}
                        {formatBytes(att.file_size_bytes)}
                        {att.is_primary ? " · Primary" : ""}
                      </span>
                    </div>
                    <div className="vault-attachment-actions">
                      <button
                        type="button"
                        className="plan-secondary-button vault-small-btn"
                        onClick={() => onOpenTicketViewer(booking, att.id)}
                      >
                        View
                      </button>
                      {!att.is_primary && (
                        <button
                          type="button"
                          className="plan-secondary-button vault-small-btn"
                          disabled={busyAttachmentId === att.id}
                          onClick={() => handleSetPrimary(att.id)}
                        >
                          Primary
                        </button>
                      )}
                      <button
                        type="button"
                        className="plan-secondary-button vault-small-btn vault-danger-text"
                        disabled={busyAttachmentId === att.id}
                        onClick={() => handleDeleteAttachment(att.id)}
                      >
                        Remove
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <footer className="vault-drawer-footer">
          <button
            type="button"
            className="plan-secondary-button vault-danger-text"
            onClick={() => onDelete(booking)}
          >
            Delete
          </button>
          <button
            type="button"
            className="plan-primary-button"
            onClick={() => onEdit(booking)}
          >
            Edit Booking
          </button>
        </footer>
      </aside>
    </div>
  );
}
