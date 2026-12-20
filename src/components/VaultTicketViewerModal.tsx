"use client";

import { useEffect, useState } from "react";
import { getVaultBlob } from "@/lib/offline/db";
import { formatBytes } from "@/lib/quotas";
import type { VaultAttachment, VaultBooking } from "@/lib/vault-types";

type WakeLockSentinelLike = {
  release: () => Promise<void>;
};

export default function VaultTicketViewerModal({
  booking,
  initialAttachmentId,
  attachmentBaseUrl = "/api/vault/attachments",
  offlineScopeKey,
  onClose,
}: {
  booking: VaultBooking | null;
  initialAttachmentId?: string | null;
  attachmentBaseUrl?: string;
  offlineScopeKey?: string;
  onClose: () => void;
}) {
  const attachments = booking?.attachments ?? [];
  const [activeId, setActiveId] = useState<string>(
    initialAttachmentId || attachments[0]?.id || "",
  );
  const [copied, setCopied] = useState(false);
  const [blobObjectUrl, setBlobObjectUrl] = useState<string | null>(null);

  const activeAttachment: VaultAttachment | null =
    attachments.find((att) => att.id === activeId) ?? attachments[0] ?? null;

  // Resolve cached IndexedDB Blob for instant offline viewing (and clean up object URL)
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (!offlineScopeKey || !activeAttachment?.id) {
      queueMicrotask(() => {
        if (active) setBlobObjectUrl(null);
      });
      return () => {
        active = false;
      };
    }
    void getVaultBlob(offlineScopeKey, activeAttachment.id).then((record) => {
      if (!active) return;
      if (record?.blob) {
        createdUrl = URL.createObjectURL(record.blob);
        setBlobObjectUrl(createdUrl);
      } else {
        setBlobObjectUrl(null);
      }
    });
    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [activeAttachment?.id, offlineScopeKey]);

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
        .catch(() => {});
    }

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      if (sentinel) {
        void sentinel.release().catch(() => {});
      }
    };
  }, [booking, onClose]);

  if (!booking || !activeAttachment) return null;

  const networkUrl = `${attachmentBaseUrl}/${activeAttachment.id}/file`;
  const fileUrl = blobObjectUrl ?? networkUrl;
  const downloadUrl = blobObjectUrl ?? `${networkUrl}?download=1`;
  const isPdf = activeAttachment.mime_type === "application/pdf";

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

  return (
    <div
      className="vault-ticket-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-ticket-title"
    >
      <div className="vault-ticket-shell">
        <header className="vault-ticket-header">
          <div className="vault-ticket-heading">
            <h2 id="vault-ticket-title">{booking.title}</h2>
            <p className="vault-ticket-hint">
              Tip: raise screen brightness for optical scanners
            </p>
          </div>

          <div className="vault-ticket-header-actions">
            {booking.confirmation_code && (
              <button
                type="button"
                className="vault-ticket-pnr-btn"
                onClick={handleCopyCode}
              >
                <code>{booking.confirmation_code}</code>
                <span>{copied ? "Copied ✓" : "Copy"}</span>
              </button>
            )}
            <a
              href={downloadUrl}
              className="plan-secondary-button vault-ticket-dl-btn"
            >
              Download
            </a>
            <button
              type="button"
              className="plan-icon-button"
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </header>

        {attachments.length > 1 && (
          <div className="vault-ticket-tabs" role="tablist">
            {attachments.map((att) => (
              <button
                key={att.id}
                type="button"
                role="tab"
                aria-selected={att.id === activeAttachment.id}
                className={`vault-ticket-tab ${
                  att.id === activeAttachment.id ? "is-active" : ""
                }`}
                onClick={() => setActiveId(att.id)}
              >
                {att.original_filename}
              </button>
            ))}
          </div>
        )}

        <div className={`vault-ticket-stage ${isPdf ? "is-pdf" : "is-image"}`}>
          {isPdf ? (
            <div className="vault-ticket-pdf-wrap">
              <div className="vault-ticket-pdf-bar">
                <span>
                  {activeAttachment.original_filename} ·{" "}
                  {formatBytes(activeAttachment.file_size_bytes)}
                </span>
                <a
                  href={fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="plan-primary-button vault-pdf-open-btn"
                >
                  Open PDF in full tab ↗
                </a>
              </div>
              <iframe
                src={fileUrl}
                title={activeAttachment.original_filename}
                className="vault-ticket-pdf-frame"
              />
            </div>
          ) : (
            <div className="vault-ticket-image-backdrop">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fileUrl}
                alt={activeAttachment.original_filename}
                className="vault-ticket-image"
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
