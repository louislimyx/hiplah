"use client";

import dynamic from "next/dynamic";
import { useEffect, useState } from "react";
import { useOnlineStatus } from "@/components/OfflineProvider";
import { getVaultBlob } from "@/lib/offline/db";
import type { VaultAttachment, VaultBooking } from "@/lib/vault-types";

const VaultPdfCanvasViewer = dynamic(
  () => import("@/components/VaultPdfCanvasViewer"),
  { ssr: false },
);

type WakeLockSentinelLike = {
  release: () => Promise<void>;
};

export default function VaultTicketViewerModal({
  booking,
  initialAttachmentId,
  attachmentBaseUrl = "/api/vault/attachments",
  offlineScopeKey,
  resolveAttachmentUrl,
  onClose,
}: {
  booking: VaultBooking | null;
  initialAttachmentId?: string | null;
  attachmentBaseUrl?: string;
  offlineScopeKey?: string;
  resolveAttachmentUrl?: (att: VaultAttachment) => string | null;
  onClose: () => void;
}) {
  const online = useOnlineStatus();
  const attachments = booking?.attachments ?? [];
  const [activeId, setActiveId] = useState<string>(
    initialAttachmentId || attachments[0]?.id || "",
  );
  const [copied, setCopied] = useState(false);
  const [cachedBlob, setCachedBlob] = useState<Blob | null>(null);
  const [blobObjectUrl, setBlobObjectUrl] = useState<string | null>(null);

  const activeAttachment: VaultAttachment | null =
    attachments.find((att) => att.id === activeId) ?? attachments[0] ?? null;

  // Resolve cached IndexedDB Blob for instant offline viewing (and clean up object URL)
  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;
    if (!offlineScopeKey || !activeAttachment?.id) {
      queueMicrotask(() => {
        if (active) {
          setCachedBlob(null);
          setBlobObjectUrl(null);
        }
      });
      return () => {
        active = false;
      };
    }
    void getVaultBlob(offlineScopeKey, activeAttachment.id).then((record) => {
      if (!active) return;
      if (record?.blob) {
        setCachedBlob(record.blob);
        createdUrl = URL.createObjectURL(record.blob);
        setBlobObjectUrl(createdUrl);
      } else {
        setCachedBlob(null);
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

  const resolvedStaticUrl = resolveAttachmentUrl?.(activeAttachment) ?? null;
  const networkUrl = `${attachmentBaseUrl}/${activeAttachment.id}/file`;
  const fileUrl = resolvedStaticUrl ?? blobObjectUrl ?? networkUrl;
  const downloadUrl = resolvedStaticUrl ?? blobObjectUrl ?? `${networkUrl}?download=1`;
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
          <div className="vault-ticket-top-row">
            <div className="vault-ticket-heading">
              <h2 id="vault-ticket-title">{booking.title}</h2>
              <p className="vault-ticket-hint">
                Tip: raise screen brightness for optical scanners
              </p>
            </div>
            <button
              type="button"
              className="vault-ticket-ctrl-btn vault-ticket-close-btn"
              aria-label="Close ticket viewer"
              onClick={onClose}
            >
              Close
            </button>
          </div>

          <div className="vault-ticket-action-row">
            {booking.confirmation_code && (
              <button
                type="button"
                className={`vault-ticket-ctrl-btn vault-ticket-pnr-btn ${
                  copied ? "is-copied" : ""
                }`}
                onClick={handleCopyCode}
              >
                <code>{booking.confirmation_code}</code>
                <span>{copied ? "Copied ✓" : "Copy"}</span>
              </button>
            )}
            <a
              href={downloadUrl}
              download={activeAttachment.original_filename}
              className="vault-ticket-ctrl-btn"
            >
              Download
            </a>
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
            <VaultPdfCanvasViewer
              key={activeAttachment.id}
              blob={cachedBlob}
              fileUrl={networkUrl}
              downloadUrl={downloadUrl}
              filename={activeAttachment.original_filename}
              online={online}
            />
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
