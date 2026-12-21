"use client";

import { useEffect, useMemo, useState } from "react";
import {
  formatVaultDayKey,
  resolveSafeTimezone,
  type VaultBooking,
  type VaultPlanDayOption,
} from "@/lib/vault-types";

function extractLocalHHMM(
  iso: string | null,
  timezone: string | null,
  allDay: boolean,
): string {
  if (!iso || allDay) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const tz = resolveSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz,
  }).formatToParts(date);
  const h = parts.find((p) => p.type === "hour")?.value;
  const m = parts.find((p) => p.type === "minute")?.value;
  if (!h || !m) return "";
  return `${h === "24" ? "00" : h}:${m}`;
}

export default function PushToPlanModal({
  vaultId,
  planTitle,
  planDays,
  booking,
  onClose,
  onPushed,
}: {
  vaultId: string;
  planTitle: string;
  planDays: VaultPlanDayOption[];
  booking: VaultBooking;
  onClose: () => void;
  onPushed: (stopId: string) => void;
}) {
  const startDayKey = formatVaultDayKey(booking.start_at, booking.timezone);
  const endDayKey = booking.end_at
    ? formatVaultDayKey(booking.end_at, booking.end_timezone ?? booking.timezone)
    : null;

  const matchedDay = useMemo(
    () =>
      planDays.find((d) => d.plan_date && d.plan_date === startDayKey) ??
      planDays[0] ??
      null,
    [planDays, startDayKey],
  );

  const [planDayId, setPlanDayId] = useState(matchedDay?.id ?? "");
  const [title, setTitle] = useState(
    booking.category === "hotel" ? `Check-in: ${booking.title}` : booking.title,
  );
  const [startTime, setStartTime] = useState(() =>
    extractLocalHHMM(booking.start_at, booking.timezone, booking.all_day),
  );
  const [address, setAddress] = useState(
    booking.address || booking.location_name || "",
  );
  const [populateStayAcrossNights, setPopulateStayAcrossNights] = useState(
    booking.category === "hotel",
  );
  const [overwriteExistingStay, setOverwriteExistingStay] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !saving) onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onClose, saving]);

  const stayCandidateDays = useMemo(() => {
    if (booking.category !== "hotel") return [];
    const selectedDay = planDays.find((d) => d.id === planDayId);
    const checkIn =
      startDayKey !== "unscheduled" ? startDayKey : selectedDay?.plan_date;
    if (!checkIn) return selectedDay ? [selectedDay] : [];
    return planDays.filter((d) => {
      if (!d.plan_date) return d.id === planDayId;
      if (endDayKey && endDayKey !== "unscheduled" && endDayKey > checkIn) {
        return d.plan_date >= checkIn && d.plan_date < endDayKey;
      }
      return d.plan_date === checkIn;
    });
  }, [booking.category, endDayKey, planDayId, planDays, startDayKey]);

  const conflictingStayDays = useMemo(
    () => stayCandidateDays.filter((d) => Boolean(d.stay_name?.trim())),
    [stayCandidateDays],
  );

  async function handleConfirm(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !planDayId) return;
    setSaving(true);
    setError("");
    try {
      const response = await fetch(
        `/api/vault/${vaultId}/bookings/${booking.id}/push-plan`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            planDayId,
            title: title.trim(),
            startTime: startTime.trim() || null,
            address: address.trim() || null,
            mapUrl: booking.map_url,
            populateStayAcrossNights:
              booking.category === "hotel" && populateStayAcrossNights,
            overwriteExistingStay,
          }),
        },
      );
      const payload = (await response.json().catch(() => ({}))) as {
        stopId?: string;
        error?: string;
      };
      if (!response.ok || !payload.stopId) {
        throw new Error(payload.error ?? "Unable to push booking to Plan.");
      }
      onPushed(payload.stopId);
      onClose();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to push booking to Plan.",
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
        aria-labelledby="push-plan-title"
      >
        <div className="plan-modal-header">
          <div>
            <p className="plan-kicker">PUSH TO PLAN</p>
            <h2 id="push-plan-title">{planTitle}</h2>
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
            <p className="vault-privacy-banner">
              Confirmation codes, passenger details, costs, and ticket files
              stay private in Vault. Only the schedule anchor below is copied.
            </p>

            {planDays.length === 0 ? (
              <p className="plan-error">
                Your linked Plan has no days yet. Add a day in hiplah Plan
                first.
              </p>
            ) : (
              <>
                <label className="vault-field">
                  <span>Plan day</span>
                  <select
                    className="vault-select"
                    value={planDayId}
                    onChange={(e) => setPlanDayId(e.target.value)}
                  >
                    {planDays.map((day) => (
                      <option key={day.id} value={day.id}>
                        Day {day.day_number}
                        {day.plan_date ? ` (${day.plan_date})` : ""} ·{" "}
                        {day.title}
                      </option>
                    ))}
                  </select>
                </label>

                <div className="vault-field-grid">
                  <label className="vault-field">
                    <span>Stop title</span>
                    <input
                      type="text"
                      required
                      maxLength={160}
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                    />
                  </label>

                  <label className="vault-field">
                    <span>Local start time (HH:MM)</span>
                    <input
                      type="time"
                      value={startTime}
                      onChange={(e) => setStartTime(e.target.value)}
                    />
                  </label>
                </div>

                <label className="vault-field">
                  <span>Address / venue</span>
                  <input
                    type="text"
                    maxLength={300}
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </label>

                {booking.category === "hotel" && stayCandidateDays.length > 0 && (
                  <div className="vault-link-section">
                    <label className="vault-checkbox-label">
                      <input
                        type="checkbox"
                        checked={populateStayAcrossNights}
                        onChange={(e) =>
                          setPopulateStayAcrossNights(e.target.checked)
                        }
                      />
                      <span>
                        Also fill Hotel / Stay across nights (
                        {stayCandidateDays.length === 1
                          ? `Day ${stayCandidateDays[0].day_number}`
                          : `Day ${stayCandidateDays[0].day_number} - Day ${
                              stayCandidateDays[stayCandidateDays.length - 1]
                                .day_number
                            }`}
                        )
                      </span>
                    </label>

                    {populateStayAcrossNights &&
                      conflictingStayDays.length > 0 && (
                        <div className="vault-warning-box">
                          <p>
                            Existing stay already set on:{" "}
                            {conflictingStayDays
                              .map(
                                (d) => `Day ${d.day_number} (${d.stay_name})`,
                              )
                              .join(", ")}
                            .
                          </p>
                          <label className="vault-checkbox-label" style={{ marginTop: 8 }}>
                            <input
                              type="checkbox"
                              checked={overwriteExistingStay}
                              onChange={(e) =>
                                setOverwriteExistingStay(e.target.checked)
                              }
                            />
                            <span>Overwrite existing stay on those days</span>
                          </label>
                        </div>
                      )}
                  </div>
                )}
              </>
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
              disabled={saving || planDays.length === 0}
            >
              {saving ? "Pushing..." : "Add to Plan"}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
