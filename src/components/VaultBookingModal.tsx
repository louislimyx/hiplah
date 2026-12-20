"use client";

import { useEffect, useRef, useState } from "react";
import {
  SUPPORTED_CURRENCIES,
  majorToMinor,
  minorToMajor,
} from "@/lib/financeMath";
import { uploadVaultAttachment } from "@/lib/vaultClientUpload";
import {
  VAULT_CATEGORIES,
  VAULT_CATEGORY_LABELS,
  VAULT_STATUSES,
  VAULT_STATUS_LABELS,
  resolveSafeTimezone,
  type VaultBooking,
  type VaultBookingCategory,
  type VaultBookingStatus,
  type VaultBookingVisibility,
} from "@/lib/vault-types";

const COMMON_TIMEZONES = [
  "Asia/Singapore",
  "Asia/Tokyo",
  "Asia/Seoul",
  "Asia/Taipei",
  "Asia/Hong_Kong",
  "Asia/Bangkok",
  "Asia/Kuala_Lumpur",
  "Asia/Jakarta",
  "Australia/Sydney",
  "Australia/Melbourne",
  "Pacific/Auckland",
  "Europe/London",
  "Europe/Paris",
  "Europe/Rome",
  "Europe/Zurich",
  "America/New_York",
  "America/Los_Angeles",
  "UTC",
];

function isoToLocalInputInTz(
  iso: string | null | undefined,
  timezone: string | null | undefined,
): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const tz = resolveSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz,
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

function localInputInTzToIso(
  localValue: string,
  timezone: string,
): string | null {
  const trimmed = localValue.trim();
  if (!trimmed) return null;
  const match = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!match) return null;
  const [, yStr, mStr, dStr, hStr, minStr] = match;
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  const h = Number(hStr);
  const min = Number(minStr);
  const tz = resolveSafeTimezone(timezone);

  // Estimate UTC epoch then refine using Intl offset in target IANA timezone
  const guessUtc = Date.UTC(y, m - 1, d, h, min, 0);
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz,
  }).formatToParts(new Date(guessUtc));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const renderedH = get("hour") === 24 ? 0 : get("hour");
  const renderedAsUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    renderedH,
    get("minute"),
    0,
  );
  const offsetMs = renderedAsUtc - guessUtc;
  return new Date(guessUtc - offsetMs).toISOString();
}

export type VaultBookingModalProps = {
  open: boolean;
  vaultId: string;
  editingBooking?: VaultBooking | null;
  onClose: () => void;
  onSaved: (booking: VaultBooking, isEdit: boolean) => void;
};

export default function VaultBookingModal({
  open,
  vaultId,
  editingBooking,
  onClose,
  onSaved,
}: VaultBookingModalProps) {
  const isEdit = Boolean(editingBooking);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const defaultTz =
    editingBooking?.timezone ||
    (typeof Intl !== "undefined"
      ? Intl.DateTimeFormat().resolvedOptions().timeZone
      : "UTC") ||
    "UTC";

  const [category, setCategory] = useState<VaultBookingCategory>(
    editingBooking?.category ?? "flight",
  );
  const [status, setStatus] = useState<VaultBookingStatus>(
    editingBooking?.status ?? "confirmed",
  );
  const [visibility, setVisibility] = useState<VaultBookingVisibility>(
    editingBooking?.visibility ?? "personal",
  );
  const [title, setTitle] = useState(editingBooking?.title ?? "");
  const [provider, setProvider] = useState(editingBooking?.provider ?? "");
  const [confirmationCode, setConfirmationCode] = useState(
    editingBooking?.confirmation_code ?? "",
  );
  const [timezone, setTimezone] = useState(defaultTz);
  const [endTimezone, setEndTimezone] = useState(
    editingBooking?.end_timezone ?? "",
  );
  const [allDay, setAllDay] = useState(editingBooking?.all_day ?? false);
  const [startLocal, setStartLocal] = useState(() =>
    isoToLocalInputInTz(editingBooking?.start_at, defaultTz),
  );
  const [endLocal, setEndLocal] = useState(() =>
    isoToLocalInputInTz(
      editingBooking?.end_at,
      editingBooking?.end_timezone ?? defaultTz,
    ),
  );
  const [locationName, setLocationName] = useState(
    editingBooking?.location_name ?? "",
  );
  const [address, setAddress] = useState(editingBooking?.address ?? "");
  const [localAddress, setLocalAddress] = useState(
    editingBooking?.local_address ?? "",
  );
  const [mapUrl, setMapUrl] = useState(editingBooking?.map_url ?? "");
  const [freeCancelLocal, setFreeCancelLocal] = useState(() =>
    isoToLocalInputInTz(editingBooking?.free_cancel_until, defaultTz),
  );
  const [currency, setCurrency] = useState(editingBooking?.currency ?? "");
  const [amountMajor, setAmountMajor] = useState(() =>
    editingBooking?.amount_minor !== null &&
    editingBooking?.amount_minor !== undefined &&
    editingBooking?.currency
      ? String(minorToMajor(editingBooking.amount_minor, editingBooking.currency))
      : "",
  );
  const [contactPhone, setContactPhone] = useState(
    editingBooking?.details_json.contact_phone ?? "",
  );
  const [extraDetail, setExtraDetail] = useState(
    editingBooking?.details_json.seat ||
      editingBooking?.details_json.room_type ||
      editingBooking?.details_json.policy_number ||
      "",
  );
  const [notes, setNotes] = useState(editingBooking?.notes ?? "");
  const [showMore, setShowMore] = useState(isEdit);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, open, saving]);

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    if (!title.trim()) {
      setError("Enter a booking title.");
      return;
    }

    setSaving(true);
    setError("");

    const parsedAmountNum = amountMajor.trim() ? Number(amountMajor) : null;
    if (
      parsedAmountNum !== null &&
      (!Number.isFinite(parsedAmountNum) || parsedAmountNum < 0)
    ) {
      setError("Cost must be a valid non-negative number.");
      setSaving(false);
      return;
    }
    const resolvedCurrency =
      parsedAmountNum !== null ? currency || "USD" : currency || null;
    const amountMinor =
      parsedAmountNum !== null && resolvedCurrency
        ? majorToMinor(parsedAmountNum, resolvedCurrency)
        : null;

    const detailsJson: Record<string, string | undefined> = {
      ...(editingBooking?.details_json ?? {}),
    };
    if (contactPhone.trim()) detailsJson.contact_phone = contactPhone.trim();
    else delete detailsJson.contact_phone;

    if (extraDetail.trim()) {
      if (category === "flight") detailsJson.seat = extraDetail.trim();
      else if (category === "hotel") detailsJson.room_type = extraDetail.trim();
      else if (category === "insurance")
        detailsJson.policy_number = extraDetail.trim();
      else detailsJson.summary = extraDetail.trim();
    }

    const startAtIso = startLocal ? localInputInTzToIso(startLocal, timezone) : null;
    const endAtIso = endLocal
      ? localInputInTzToIso(endLocal, endTimezone || timezone)
      : null;
    const freeCancelIso = freeCancelLocal
      ? localInputInTzToIso(freeCancelLocal, timezone)
      : null;

    const payload = {
      category,
      status,
      visibility,
      title: title.trim(),
      provider: provider.trim() || null,
      confirmation_code: confirmationCode.trim() || null,
      start_at: startAtIso,
      end_at: endAtIso,
      timezone: timezone || null,
      end_timezone: endTimezone || null,
      all_day: allDay,
      location_name: locationName.trim() || null,
      address: address.trim() || null,
      local_address: localAddress.trim() || null,
      map_url: mapUrl.trim() || null,
      free_cancel_until: freeCancelIso,
      amount_minor: amountMinor,
      currency: resolvedCurrency,
      details_json: detailsJson,
      notes: notes.trim() || null,
    };

    try {
      const endpoint = isEdit
        ? `/api/vault/${vaultId}/bookings/${editingBooking!.id}`
        : `/api/vault/${vaultId}/bookings`;
      const response = await fetch(endpoint, {
        method: isEdit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as {
        booking?: VaultBooking;
        error?: string;
      };
      if (!response.ok || !data.booking) {
        throw new Error(data.error ?? "Unable to save booking.");
      }

      let savedBooking = data.booking;

      // Upload any files attached directly in the form
      if (pendingFiles.length > 0) {
        const uploaded = [];
        for (const [idx, file] of pendingFiles.entries()) {
          const att = await uploadVaultAttachment({
            vaultId,
            bookingId: savedBooking.id,
            file,
            isPrimary: savedBooking.attachments.length === 0 && idx === 0,
          });
          uploaded.push(att);
        }
        savedBooking = {
          ...savedBooking,
          attachments: [...savedBooking.attachments, ...uploaded],
        };
      }

      onSaved(savedBooking, isEdit);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to save booking.");
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  const timezoneOptions = COMMON_TIMEZONES.includes(timezone)
    ? COMMON_TIMEZONES
    : [timezone, ...COMMON_TIMEZONES];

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
        aria-labelledby="vault-booking-modal-title"
      >
        <div className="plan-modal-header">
          <div>
            <p className="plan-kicker">
              {isEdit ? "EDIT BOOKING" : "ADD BOOKING"}
            </p>
            <h2 id="vault-booking-modal-title">
              {isEdit ? "Update booking details" : "Add booking to Vault"}
            </h2>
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

        <form className="vault-form" onSubmit={handleSubmit}>
          <div className="vault-form-body">
            {!isEdit && (
              <div className="vault-dropzone">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="application/pdf,image/jpeg,image/png,image/webp,image/heic,image/heif,.pdf,.jpg,.jpeg,.png,.webp,.heic,.heif"
                  multiple
                  hidden
                  onChange={(e) => {
                    const picked = Array.from(e.target.files ?? []);
                    e.target.value = "";
                    if (picked.length > 0) {
                      setPendingFiles((prev) => [...prev, ...picked].slice(0, 5));
                    }
                  }}
                />
                <div className="vault-dropzone-copy">
                  <strong>Attach original PDF or ticket image (optional)</strong>
                  <span>PDF, JPG, PNG, WebP, or HEIC up to 10 MB each.</span>
                </div>
                <button
                  type="button"
                  className="plan-secondary-button vault-small-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose file
                </button>
                {pendingFiles.length > 0 && (
                  <ul className="vault-pending-files">
                    {pendingFiles.map((file, index) => (
                      <li key={`${file.name}-${index}`}>
                        <span>{file.name}</span>
                        <button
                          type="button"
                          onClick={() =>
                            setPendingFiles((prev) =>
                              prev.filter((_, i) => i !== index),
                            )
                          }
                        >
                          Remove
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="vault-field-grid">
              <label className="vault-field">
                <span>Category</span>
                <select
                  className="vault-select"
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
                <span>Status</span>
                <select
                  className="vault-select"
                  value={status}
                  onChange={(e) =>
                    setStatus(e.target.value as VaultBookingStatus)
                  }
                >
                  {VAULT_STATUSES.map((st) => (
                    <option key={st} value={st}>
                      {VAULT_STATUS_LABELS[st]}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="vault-field">
              <span>Title *</span>
              <input
                type="text"
                required
                maxLength={180}
                placeholder="e.g. SQ638 Singapore to Tokyo Narita"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </label>

            <div className="vault-field-grid">
              <label className="vault-field">
                <span>Confirmation / PNR code</span>
                <input
                  type="text"
                  maxLength={80}
                  placeholder="e.g. AB12CD"
                  value={confirmationCode}
                  onChange={(e) => setConfirmationCode(e.target.value)}
                />
              </label>

              <label className="vault-field">
                <span>Provider / platform</span>
                <input
                  type="text"
                  maxLength={120}
                  placeholder="e.g. Singapore Airlines, Booking.com"
                  value={provider}
                  onChange={(e) => setProvider(e.target.value)}
                />
              </label>
            </div>

            <div className="vault-field-grid">
              <label className="vault-field">
                <span>Start date & time</span>
                <input
                  type="datetime-local"
                  value={startLocal}
                  onChange={(e) => setStartLocal(e.target.value)}
                />
              </label>

              <label className="vault-field">
                <span>Timezone (start)</span>
                <select
                  className="vault-select"
                  value={timezone}
                  onChange={(e) => setTimezone(e.target.value)}
                >
                  {timezoneOptions.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="vault-field-grid">
              <label className="vault-field">
                <span>End date & time (optional)</span>
                <input
                  type="datetime-local"
                  value={endLocal}
                  onChange={(e) => setEndLocal(e.target.value)}
                />
              </label>

              <label className="vault-field">
                <span>Arrival / end timezone (optional)</span>
                <select
                  className="vault-select"
                  value={endTimezone}
                  onChange={(e) => setEndTimezone(e.target.value)}
                >
                  <option value="">Same as start timezone</option>
                  {timezoneOptions.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="vault-inline-row">
              <label className="vault-checkbox-label">
                <input
                  type="checkbox"
                  checked={allDay}
                  onChange={(e) => setAllDay(e.target.checked)}
                />
                <span>All-day / date-only booking</span>
              </label>

              <div className="vault-visibility-toggle is-compact">
                <button
                  type="button"
                  className={visibility === "personal" ? "is-active" : ""}
                  onClick={() => setVisibility("personal")}
                >
                  Personal
                </button>
                <button
                  type="button"
                  className={visibility === "shared" ? "is-active" : ""}
                  onClick={() => setVisibility("shared")}
                >
                  Shared
                </button>
              </div>
            </div>

            <button
              type="button"
              className="vault-more-toggle"
              onClick={() => setShowMore((v) => !v)}
            >
              {showMore
                ? "Hide location, cancellation & notes"
                : "+ Add location, local taxi address, free cancel date, cost & notes"}
            </button>

            {showMore && (
              <div className="vault-more-section">
                <label className="vault-field">
                  <span>Location / venue name</span>
                  <input
                    type="text"
                    maxLength={160}
                    placeholder="e.g. Changi Airport Terminal 3 or Park Hyatt Tokyo"
                    value={locationName}
                    onChange={(e) => setLocationName(e.target.value)}
                  />
                </label>

                <label className="vault-field">
                  <span>Address (English / searchable)</span>
                  <input
                    type="text"
                    maxLength={300}
                    placeholder="Street address and city for Google Maps"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </label>

                <label className="vault-field">
                  <span>Local-language address (for Show to Driver)</span>
                  <input
                    type="text"
                    maxLength={300}
                    placeholder="e.g. 東京都新宿区西新宿3-7-1-2"
                    value={localAddress}
                    onChange={(e) => setLocalAddress(e.target.value)}
                  />
                </label>

                <div className="vault-field-grid">
                  <label className="vault-field">
                    <span>Free cancellation until</span>
                    <input
                      type="datetime-local"
                      value={freeCancelLocal}
                      onChange={(e) => setFreeCancelLocal(e.target.value)}
                    />
                  </label>

                  <label className="vault-field">
                    <span>Map link (optional)</span>
                    <input
                      type="url"
                      maxLength={1000}
                      placeholder="https://maps.google.com/..."
                      value={mapUrl}
                      onChange={(e) => setMapUrl(e.target.value)}
                    />
                  </label>
                </div>

                <div className="vault-field-grid">
                  <label className="vault-field">
                    <span>Total cost (optional)</span>
                    <input
                      type="number"
                      step="any"
                      min="0"
                      placeholder="0.00"
                      value={amountMajor}
                      onChange={(e) => setAmountMajor(e.target.value)}
                    />
                  </label>

                  <label className="vault-field">
                    <span>Currency</span>
                    <select
                      className="vault-select"
                      value={currency}
                      onChange={(e) => setCurrency(e.target.value)}
                    >
                      <option value="">Select currency</option>
                      {SUPPORTED_CURRENCIES.map((c) => (
                        <option key={c.code} value={c.code}>
                          {c.code} - {c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>

                <div className="vault-field-grid">
                  <label className="vault-field">
                    <span>
                      {category === "flight"
                        ? "Seat / baggage note"
                        : category === "hotel"
                          ? "Room type"
                          : category === "insurance"
                            ? "Policy number"
                            : "Key detail"}
                    </span>
                    <input
                      type="text"
                      maxLength={200}
                      value={extraDetail}
                      onChange={(e) => setExtraDetail(e.target.value)}
                    />
                  </label>

                  <label className="vault-field">
                    <span>Contact / emergency phone</span>
                    <input
                      type="text"
                      maxLength={60}
                      placeholder="+81 ..."
                      value={contactPhone}
                      onChange={(e) => setContactPhone(e.target.value)}
                    />
                  </label>
                </div>

                <label className="vault-field">
                  <span>Notes / check-in instructions</span>
                  <textarea
                    rows={3}
                    maxLength={2000}
                    placeholder="Check-in window, luggage drop, door code, or fare rules..."
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                </label>
              </div>
            )}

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
              {saving
                ? "Saving..."
                : isEdit
                  ? "Save Changes"
                  : "Save Booking"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
