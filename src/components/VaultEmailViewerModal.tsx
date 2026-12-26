"use client";

import { useEffect, useState } from "react";
import { bookingHasEmail, type VaultBooking } from "@/lib/vault-types";

type LoadedEmailPayload = {
  email_text_body: string | null;
  email_html_snapshot: string | null;
};

function formatReceivedAt(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function buildSandboxedSrcDoc(sanitizedHtml: string): string {
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline';" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  html, body {
    margin: 0;
    padding: 16px;
    background: #ffffff;
    color: #161616;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.55;
    word-break: break-word;
  }
  img { max-width: 100%; height: auto; }
  table { max-width: 100% !important; }
  pre { white-space: pre-wrap; overflow-x: auto; }
  a { color: #2b5d8a; }
</style>
</head>
<body>${sanitizedHtml}</body>
</html>`;
}

export default function VaultEmailViewerModal({
  booking,
  onClose,
  onOpenAiImport,
  emailFetchUrl,
  onEmailLoaded,
}: {
  booking: VaultBooking | null;
  onClose: () => void;
  onOpenAiImport?: () => void;
  emailFetchUrl?: string;
  onEmailLoaded?: (bookingId: string, payload: LoadedEmailPayload) => void;
}) {
  const initialHtml = booking?.email_html_snapshot?.trim() ? booking.email_html_snapshot : null;
  const initialText = booking?.email_text_body?.trim() ? booking.email_text_body : null;
  const [fetched, setFetched] = useState<{
    bookingId: string;
    payload: LoadedEmailPayload;
  } | null>(null);
  const [loadErrorState, setLoadErrorState] = useState<{
    bookingId: string;
    message: string;
  } | null>(null);
  const [mode, setMode] = useState<"html" | "text">("html");
  const [copied, setCopied] = useState(false);

  const fetchedForCurrent =
    booking && fetched?.bookingId === booking.id ? fetched.payload : null;
  const loadError =
    booking && loadErrorState?.bookingId === booking.id
      ? loadErrorState.message
      : "";
  const htmlSnapshot = initialHtml ?? fetchedForCurrent?.email_html_snapshot ?? null;
  const textBody = initialText ?? fetchedForCurrent?.email_text_body ?? null;
  const hasHtml = Boolean(htmlSnapshot?.trim());
  const hasText = Boolean(textBody?.trim());
  const loading = Boolean(
    booking &&
      !initialHtml &&
      !initialText &&
      emailFetchUrl &&
      !fetchedForCurrent &&
      !loadError,
  );

  useEffect(() => {
    if (!booking) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [booking, onClose]);

  useEffect(() => {
    if (!booking) return;
    if (initialHtml || initialText || !emailFetchUrl) return;

    let active = true;
    const bookingId = booking.id;

    void fetch(emailFetchUrl, { cache: "no-store" })
      .then(async (res) => {
        const data = (await res.json().catch(() => ({}))) as {
          email_text_body?: string | null;
          email_html_snapshot?: string | null;
          error?: string;
        };
        if (!res.ok) {
          throw new Error(data.error ?? "Unable to load original email.");
        }
        const payload: LoadedEmailPayload = {
          email_text_body: data.email_text_body ?? null,
          email_html_snapshot: data.email_html_snapshot ?? null,
        };
        if (active) {
          setFetched({ bookingId, payload });
          onEmailLoaded?.(bookingId, payload);
        }
      })
      .catch((err) => {
        if (!active) return;
        const offline =
          typeof navigator !== "undefined" && navigator.onLine === false;
        setLoadErrorState({
          bookingId,
          message: offline
            ? "Original email is unavailable offline. Parsed booking details and saved PDF/QR tickets remain accessible."
            : err instanceof Error
              ? err.message
              : "Unable to load original email.",
        });
      });

    return () => {
      active = false;
    };
  }, [booking, emailFetchUrl, initialHtml, initialText, onEmailLoaded]);

  if (!booking || (!bookingHasEmail(booking) && !hasHtml && !hasText)) {
    return null;
  }

  const activeMode =
    mode === "html" && !hasHtml
      ? "text"
      : mode === "text" && !hasText
        ? "html"
        : mode;

  async function handleCopyText() {
    const text = textBody?.trim();
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <div
      className="vault-email-overlay"
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-email-viewer-title"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="vault-email-modal-shell">
        <header className="vault-email-modal-head">
          <div className="vault-email-modal-top">
            <div className="vault-email-modal-titles">
              <span className="vault-section-kicker">ORIGINAL EMAIL</span>
              <h2 id="vault-email-viewer-title">
                {booking.source_email_subject || booking.title}
              </h2>
              <p className="vault-email-meta-line">
                {[
                  booking.source_email_from
                    ? `From: ${booking.source_email_from}`
                    : null,
                  booking.source_email_received_at
                    ? `Received ${formatReceivedAt(booking.source_email_received_at)}`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
            </div>
            <button
              type="button"
              className="vault-ticket-ctrl-btn vault-ticket-close-btn"
              onClick={onClose}
            >
              Close
            </button>
          </div>

          <div className="vault-email-modal-toolbar">
            {hasHtml && hasText && (
              <div className="vault-email-mode-tabs" role="tablist">
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMode === "html"}
                  className={`vault-filter-pill ${
                    activeMode === "html" ? "is-active" : ""
                  }`}
                  onClick={() => setMode("html")}
                >
                  Formatted Email
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeMode === "text"}
                  className={`vault-filter-pill ${
                    activeMode === "text" ? "is-active" : ""
                  }`}
                  onClick={() => setMode("text")}
                >
                  Plain Text
                </button>
              </div>
            )}

            <div className="vault-email-modal-actions">
              {hasText && (
                <button
                  type="button"
                  className="plan-secondary-button"
                  onClick={() => void handleCopyText()}
                >
                  {copied ? "Copied text ✓" : "Copy text for AI"}
                </button>
              )}
              {onOpenAiImport && (
                <button
                  type="button"
                  className="plan-primary-button"
                  onClick={() => {
                    onClose();
                    onOpenAiImport();
                  }}
                >
                  Open AI Import
                </button>
              )}
            </div>
          </div>
        </header>

        <div className="vault-email-modal-body">
          {loading ? (
            <p className="vault-email-plaintext">Loading original email...</p>
          ) : loadError ? (
            <p className="vault-email-plaintext" role="alert">
              {loadError}
            </p>
          ) : activeMode === "html" && htmlSnapshot ? (
            <iframe
              className="vault-email-iframe"
              sandbox=""
              referrerPolicy="no-referrer"
              title={booking.source_email_subject || "Original booking email"}
              srcDoc={buildSandboxedSrcDoc(htmlSnapshot)}
            />
          ) : (
            <pre className="vault-email-plaintext">
              {textBody || "No plain-text content available."}
            </pre>
          )}
        </div>
      </div>
    </div>
  );
}
