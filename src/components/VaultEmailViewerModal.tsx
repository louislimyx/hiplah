"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { bookingHasEmail, type VaultBooking } from "@/lib/vault-types";

type LoadedEmailPayload = {
  email_text_body: string | null;
  email_html_snapshot: string | null;
};

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 1.5;
const ZOOM_STEP = 0.1;
const EMAIL_BASE_WIDTH = 650;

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

/**
 * Strips remote <img> tags whose src is not data: or blob: (e.g. airline spacer
 * GIFs with alt="spacing" or tracking pixels blocked by srcDoc CSP), while
 * preserving inline data:/blob: QR codes and barcodes.
 */
function stripBlockedRemoteImages(html: string): string {
  return html.replace(/<img\b[^>]*>/gi, (imgTag) => {
    if (/\bdata-vault-cid\s*=/i.test(imgTag)) return imgTag;
    const srcMatch = imgTag.match(
      /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
    );
    if (!srcMatch) return "";
    const rawSrc = (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3] ?? "")
      .replace(/[\u0000-\u0020]+/g, "")
      .toLowerCase();
    if (rawSrc.startsWith("data:") || rawSrc.startsWith("blob:")) {
      if (
        rawSrc.startsWith("data:image/svg") ||
        rawSrc.startsWith("data:text/html")
      ) {
        return "";
      }
      return imgTag;
    }
    return "";
  });
}

function buildSandboxedSrcDoc(sanitizedHtml: string, zoomFactor: number): string {
  const cleanedHtml = stripBlockedRemoteImages(sanitizedHtml);
  const safeZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, zoomFactor));
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data: blob:; style-src 'unsafe-inline';" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<style>
  html {
    margin: 0;
    padding: 0;
    background: #ffffff;
    overflow: auto;
    -webkit-overflow-scrolling: touch;
  }
  body {
    margin: 0;
    padding: 14px;
    background: #ffffff;
    color: #161616;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
    font-size: 14px;
    line-height: 1.55;
    word-break: break-word;
    box-sizing: border-box;
    width: fit-content;
    min-width: 100%;
    zoom: ${safeZoom.toFixed(3)};
  }
  img { max-width: 100%; height: auto; }
  pre { white-space: pre-wrap; overflow-x: auto; }
  a { color: #2b5d8a; }
</style>
</head>
<body>${cleanedHtml}</body>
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
  const initialHtml = booking?.email_html_snapshot?.trim()
    ? booking.email_html_snapshot
    : null;
  const initialText = booking?.email_text_body?.trim()
    ? booking.email_text_body
    : null;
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
  const [maximized, setMaximized] = useState(false);
  const [containerWidth, setContainerWidth] = useState(0);
  const [zoomMode, setZoomMode] = useState<"fit" | "manual">("fit");
  const [manualZoom, setManualZoom] = useState(1);
  const bodyRef = useRef<HTMLDivElement>(null);

  const fetchedForCurrent =
    booking && fetched?.bookingId === booking.id ? fetched.payload : null;
  const loadError =
    booking && loadErrorState?.bookingId === booking.id
      ? loadErrorState.message
      : "";
  const htmlSnapshot =
    initialHtml ?? fetchedForCurrent?.email_html_snapshot ?? null;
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
    const el = bodyRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect?.width ?? 0;
      if (width > 0) {
        setContainerWidth(Math.round(width));
      }
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [booking, maximized]);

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

  const fitZoom = useMemo(() => {
    if (containerWidth <= 0) return 1;
    return Math.min(
      1,
      Math.max(MIN_ZOOM, (containerWidth - 16) / EMAIL_BASE_WIDTH),
    );
  }, [containerWidth]);

  const activeZoom = zoomMode === "fit" ? fitZoom : manualZoom;
  const activeZoomPercent = Math.round(activeZoom * 100);

  const srcDoc = useMemo(() => {
    if (!htmlSnapshot) return "";
    return buildSandboxedSrcDoc(htmlSnapshot, activeZoom);
  }, [htmlSnapshot, activeZoom]);

  if (!booking || (!bookingHasEmail(booking) && !hasHtml && !hasText)) {
    return null;
  }

  const activeMode =
    mode === "html" && !hasHtml
      ? "text"
      : mode === "text" && !hasText
        ? "html"
        : mode;

  const subjectTitle = booking.source_email_subject || booking.title;

  function stepZoom(delta: number) {
    const next = Math.min(
      MAX_ZOOM,
      Math.max(MIN_ZOOM, Math.round((activeZoom + delta) * 20) / 20),
    );
    setManualZoom(next);
    setZoomMode("manual");
  }

  function toggleFitZoom() {
    if (zoomMode === "fit") {
      setManualZoom(1);
      setZoomMode("manual");
    } else {
      setZoomMode("fit");
    }
  }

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

  const zoomControls =
    activeMode === "html" && hasHtml ? (
      <div
        className="vault-email-zoom-group"
        role="group"
        aria-label="Email zoom controls"
      >
        <button
          type="button"
          className="vault-email-zoom-btn"
          aria-label="Zoom out"
          title="Zoom out"
          disabled={activeZoom <= MIN_ZOOM + 0.005}
          onClick={() => stepZoom(-ZOOM_STEP)}
        >
          -
        </button>
        <button
          type="button"
          className={`vault-email-zoom-pill ${
            zoomMode === "fit" ? "is-fit" : ""
          }`}
          aria-label="Toggle fit to width or 100%"
          title={
            zoomMode === "fit"
              ? "Switch to 100% zoom"
              : "Reset to auto-fit width"
          }
          onClick={toggleFitZoom}
        >
          {zoomMode === "fit"
            ? activeZoomPercent < 100
              ? `Fit · ${activeZoomPercent}%`
              : "Fit"
            : `${activeZoomPercent}%`}
        </button>
        <button
          type="button"
          className="vault-email-zoom-btn"
          aria-label="Zoom in"
          title="Zoom in"
          disabled={activeZoom >= MAX_ZOOM - 0.005}
          onClick={() => stepZoom(ZOOM_STEP)}
        >
          +
        </button>
      </div>
    ) : null;

  return (
    <div
      className={`vault-email-overlay${maximized ? " is-maximized" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby="vault-email-viewer-title"
      onClick={(event) => {
        if (!maximized && event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`vault-email-modal-shell${maximized ? " is-maximized" : ""}`}
      >
        {maximized ? (
          <header className="vault-email-slim-bar">
            <h2
              id="vault-email-viewer-title"
              className="vault-email-slim-title"
              title={subjectTitle}
            >
              {subjectTitle}
            </h2>
            <div className="vault-email-slim-actions">
              {zoomControls}
              <button
                type="button"
                className="vault-email-icon-btn"
                aria-label="Restore email viewer"
                title="Restore"
                onClick={() => setMaximized(false)}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M6 2.5V6H2.5M10 2.5V6h3.5M6 13.5V10H2.5M10 13.5V10h3.5"
                    stroke="currentColor"
                    strokeWidth="1.4"
                    strokeLinecap="square"
                  />
                </svg>
              </button>
              <button
                type="button"
                className="vault-email-icon-btn"
                aria-label="Close email viewer"
                title="Close"
                onClick={onClose}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 16 16"
                  fill="none"
                  aria-hidden="true"
                >
                  <path
                    d="M3.5 3.5l9 9M12.5 3.5l-9 9"
                    stroke="currentColor"
                    strokeWidth="1.5"
                    strokeLinecap="square"
                  />
                </svg>
              </button>
            </div>
          </header>
        ) : (
          <header className="vault-email-modal-head">
            <div className="vault-email-modal-top">
              <div className="vault-email-modal-titles">
                <span className="vault-section-kicker">ORIGINAL EMAIL</span>
                <h2 id="vault-email-viewer-title">{subjectTitle}</h2>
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
              <div className="vault-email-head-controls">
                <button
                  type="button"
                  className="vault-email-icon-btn"
                  aria-label="Maximize email viewer"
                  title="Maximize"
                  onClick={() => setMaximized(true)}
                >
                  <svg
                    width="15"
                    height="15"
                    viewBox="0 0 16 16"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M2.5 6V2.5H6M10 2.5h3.5V6M2.5 10v3.5H6M13.5 10v3.5H10"
                      stroke="currentColor"
                      strokeWidth="1.4"
                      strokeLinecap="square"
                    />
                  </svg>
                </button>
                <button
                  type="button"
                  className="vault-ticket-ctrl-btn vault-ticket-close-btn"
                  onClick={onClose}
                >
                  Close
                </button>
              </div>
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
                {zoomControls}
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
        )}

        <div ref={bodyRef} className="vault-email-modal-body">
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
              srcDoc={srcDoc}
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
