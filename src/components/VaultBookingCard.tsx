"use client";

import { memo, useState } from "react";
import {
  VAULT_CATEGORY_LABELS,
  VAULT_STATUS_LABELS,
  bookingHasEmail,
  buildVaultMapLink,
  formatFreeCancelCountdown,
  formatVaultDateTime,
  type VaultBooking,
} from "@/lib/vault-types";

export type VaultBookingCardProps = {
  booking: VaultBooking;
  highlightLabel?: string | null;
  nowMs?: number;
  selectMode?: boolean;
  selected?: boolean;
  onToggleSelect?: (bookingId: string) => void;
  onOpenDetails: (booking: VaultBooking) => void;
  onOpenDriverCard: (booking: VaultBooking) => void;
  onOpenTicketViewer: (booking: VaultBooking) => void;
  onOpenEmail?: (booking: VaultBooking) => void;
  onReview?: (booking: VaultBooking) => void;
};

function renderTitleWithArrows(text: string) {
  const parts = text.split(/\s*(?:->|→)\s*/);
  if (parts.length <= 1) return text;
  return parts.map((part, idx) => (
    <span key={`${idx}-${part}`}>
      {idx > 0 && (
        <span className="vault-title-arrow" aria-hidden="true">
          →
        </span>
      )}
      {part}
    </span>
  ));
}

function VaultBookingCard({
  booking,
  highlightLabel,
  nowMs,
  selectMode = false,
  selected = false,
  onToggleSelect,
  onOpenDetails,
  onOpenDriverCard,
  onOpenTicketViewer,
  onOpenEmail,
  onReview,
}: VaultBookingCardProps) {
  const [copied, setCopied] = useState(false);

  const startLabel = formatVaultDateTime(booking.start_at, booking.timezone, {
    allDay: booking.all_day,
  });
  const endTimezone = booking.end_timezone ?? booking.timezone;
  const endLabel = booking.end_at
    ? formatVaultDateTime(booking.end_at, endTimezone, {
        allDay: booking.all_day,
        timeOnly:
          !booking.all_day &&
          booking.start_at !== null &&
          booking.start_at.slice(0, 10) === booking.end_at.slice(0, 10) &&
          (booking.end_timezone ?? booking.timezone) === booking.timezone,
      })
    : "";

  const freeCancel =
    booking.status !== "cancelled"
      ? formatFreeCancelCountdown(
          booking.free_cancel_until,
          booking.timezone,
          nowMs,
        )
      : null;

  const mapLink = buildVaultMapLink(booking);
  const hasDriverCard = Boolean(
    booking.local_address?.trim() || booking.address?.trim(),
  );
  const attachmentCount = booking.attachments.length;

  async function handleCopyCode(event: React.MouseEvent) {
    event.stopPropagation();
    if (!booking.confirmation_code) return;
    try {
      await navigator.clipboard.writeText(booking.confirmation_code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard API fallback ignored silently
    }
  }

  return (
    <article
      className={`vault-booking-card ${
        booking.status === "cancelled" ? "is-cancelled" : ""
      } ${highlightLabel ? "is-highlighted" : ""} ${
        selectMode ? "is-select-mode" : ""
      } ${selected ? "is-selected" : ""}`}
      onClick={
        selectMode && onToggleSelect
          ? () => onToggleSelect(booking.id)
          : undefined
      }
    >
      <div className="vault-booking-card-top">
        <div className="vault-booking-badges">
          {selectMode && onToggleSelect && (
            <label
              className="vault-inline-checkbox"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="checkbox"
                checked={selected}
                aria-label={`Select ${booking.title}`}
                onChange={() => onToggleSelect(booking.id)}
              />
            </label>
          )}
          {highlightLabel && (
            <span className="vault-badge vault-badge-highlight">
              {highlightLabel}
            </span>
          )}
          <span className="vault-badge vault-badge-category">
            {VAULT_CATEGORY_LABELS[booking.category]}
          </span>
          <span className={`vault-badge vault-badge-status-${booking.status}`}>
            {VAULT_STATUS_LABELS[booking.status]}
          </span>
          <span
            className={`vault-badge ${
              booking.visibility === "shared"
                ? "vault-badge-shared"
                : "vault-badge-personal"
            }`}
          >
            {booking.visibility === "shared" ? "Shared" : "Personal"}
          </span>
          {booking.needs_review && (
            <span className="vault-badge vault-badge-review">Needs review</span>
          )}
          {booking.pushed_plan_stop_id && (
            <span className="vault-badge vault-badge-synced">In Plan</span>
          )}
          {booking.pushed_finance_entry_id && (
            <span className="vault-badge vault-badge-synced">In Finance</span>
          )}
        </div>

        {booking.provider && (
          <span className="vault-booking-provider">{booking.provider}</span>
        )}
      </div>

      <div className="vault-booking-main">
        <h3 className="vault-booking-title">
          {renderTitleWithArrows(booking.title)}
        </h3>

        {(startLabel || endLabel) && (
          <p className="vault-booking-datetime">
            {startLabel}
            {endLabel ? (
              <>
                <span className="vault-title-arrow" aria-hidden="true">
                  →
                </span>
                {endLabel}
              </>
            ) : (
              ""
            )}
          </p>
        )}

        {(booking.location_name || booking.address) && (
          <p className="vault-booking-location">
            {booking.location_name}
            {booking.location_name && booking.address ? " · " : ""}
            {booking.address}
          </p>
        )}

        {freeCancel && !freeCancel.expired && (
          <p
            className={`vault-free-cancel-pill ${
              freeCancel.urgent ? "is-urgent" : ""
            }`}
          >
            {freeCancel.label}
          </p>
        )}
      </div>

      {booking.confirmation_code && (
        <div className="vault-pnr-bar">
          <div className="vault-pnr-copy-group">
            <span className="vault-pnr-label">CONF / PNR</span>
            <code className="vault-pnr-code">{booking.confirmation_code}</code>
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

      {!selectMode && (
        <div className="vault-booking-actions">
          {booking.needs_review && onReview && (
            <button
              type="button"
              className="plan-primary-button vault-action-btn"
              onClick={() => onReview(booking)}
            >
              Review
            </button>
          )}
          {attachmentCount > 0 && (
            <button
              type="button"
              className="plan-primary-button vault-action-btn"
              onClick={() => onOpenTicketViewer(booking)}
            >
              Ticket / QR{attachmentCount > 1 ? ` (${attachmentCount})` : ""}
            </button>
          )}
          {hasDriverCard && (
            <button
              type="button"
              className="plan-secondary-button vault-action-btn"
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
              className="plan-secondary-button vault-action-btn"
            >
              Map ↗
            </a>
          )}
          {onOpenEmail && bookingHasEmail(booking) && (
            <button
              type="button"
              className="plan-secondary-button vault-action-btn"
              onClick={() => onOpenEmail(booking)}
            >
              View email
            </button>
          )}
          <button
            type="button"
            className="plan-secondary-button vault-action-btn"
            onClick={() => onOpenDetails(booking)}
          >
            Details
          </button>
        </div>
      )}
    </article>
  );
}

export default memo(VaultBookingCard);
