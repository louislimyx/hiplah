"use client";

import { useEffect, useState } from "react";
import type { VaultBooking } from "@/lib/vault-types";

type WakeLockSentinelLike = {
  release: () => Promise<void>;
};

export default function VaultDriverCardModal({
  booking,
  onClose,
}: {
  booking: VaultBooking | null;
  onClose: () => void;
}) {
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!booking) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);

    let sentinel: WakeLockSentinelLike | null = null;
    const nav = navigator as Navigator & {
      wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinelLike> };
    };
    if (nav.wakeLock?.request) {
      nav.wakeLock
        .request("screen")
        .then((lock) => {
          sentinel = lock;
        })
        .catch(() => {
          // Ignore WakeLock permission errors
        });
    }

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [booking, onClose]);

  if (!booking) return null;

  const primaryAddress =
    booking.local_address?.trim() || booking.address?.trim() || "";
  const secondaryAddress =
    booking.local_address?.trim() && booking.address?.trim()
      ? booking.address.trim()
      : "";
  const phone =
    booking.details_json.contact_phone ||
    booking.details_json.emergency_phone ||
    "";

  async function handleCopyAddress() {
    if (!primaryAddress) return;
    try {
      await navigator.clipboard.writeText(primaryAddress);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div
      className="vault-driver-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-driver-title"
    >
      <div className="vault-driver-card">
        <div className="vault-driver-top">
          <span className="vault-driver-kicker">SHOW TO DRIVER</span>
          <button
            type="button"
            className="vault-driver-close"
            onClick={onClose}
          >
            Close
          </button>
        </div>

        <div className="vault-driver-content">
          <h2 id="vault-driver-title" className="vault-driver-place">
            {booking.location_name || booking.title}
          </h2>

          {primaryAddress && (
            <p className="vault-driver-address-large">{primaryAddress}</p>
          )}

          {secondaryAddress && (
            <p className="vault-driver-address-sub">{secondaryAddress}</p>
          )}

          {phone && (
            <p className="vault-driver-phone">
              <span>Tel:</span> {phone}
            </p>
          )}
        </div>

        <div className="vault-driver-actions">
          <button
            type="button"
            className="vault-driver-copy-btn"
            onClick={handleCopyAddress}
          >
            {copied ? "Address copied ✓" : "Copy address"}
          </button>
          <button
            type="button"
            className="vault-driver-done-btn"
            onClick={onClose}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
