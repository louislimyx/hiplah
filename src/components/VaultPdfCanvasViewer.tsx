"use client";

import { useEffect, useRef, useState } from "react";
import {
  BINARY_FETCH_TIMEOUT_MS,
  fetchWithTimeout,
} from "@/lib/offline/fetchUtils";

type PdfRenderStatus = "loading" | "ready" | "error";

/**
 * Polyfill Promise.withResolvers for older Android Chrome (< 119) / WebViews
 * before loading PDF.js legacy build.
 */
function ensurePromiseWithResolvers(): void {
  const PromiseCtor = Promise as typeof Promise & {
    withResolvers?: <T>() => {
      promise: Promise<T>;
      resolve: (value: T | PromiseLike<T>) => void;
      reject: (reason?: unknown) => void;
    };
  };
  if (typeof PromiseCtor.withResolvers !== "function") {
    PromiseCtor.withResolvers = function withResolvers<T>() {
      let resolve!: (value: T | PromiseLike<T>) => void;
      let reject!: (reason?: unknown) => void;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
  }
}

export default function VaultPdfCanvasViewer({
  blob,
  fileUrl,
  downloadUrl,
  filename,
  online,
}: {
  blob: Blob | null;
  fileUrl: string;
  downloadUrl: string;
  filename: string;
  online: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const pagesHostRef = useRef<HTMLDivElement>(null);
  const [status, setStatus] = useState<PdfRenderStatus>("loading");
  const [pageCount, setPageCount] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;
    let destroyDoc: (() => Promise<void>) | null = null;

    async function renderPdf() {
      setStatus("loading");
      setErrorMessage("");
      setPageCount(0);

      try {
        ensurePromiseWithResolvers();
        const pdfjsLib = await import("pdfjs-dist/legacy/build/pdf.mjs");
        pdfjsLib.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";

        let data: ArrayBuffer;
        if (blob) {
          data = await blob.arrayBuffer();
        } else {
          const response = await fetchWithTimeout(
            fileUrl,
            {
              credentials: "same-origin",
              cache: "no-store",
            },
            BINARY_FETCH_TIMEOUT_MS,
          );
          if (!response.ok) {
            throw new Error("Unable to load PDF file.");
          }
          data = await response.arrayBuffer();
        }
        if (cancelled) return;

        const loadingTask = pdfjsLib.getDocument({
          data: new Uint8Array(data),
        });
        destroyDoc = () => loadingTask.destroy();
        const pdfDoc = await loadingTask.promise;

        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        const total = pdfDoc.numPages;
        setPageCount(total);

        const host = pagesHostRef.current;
        const container = containerRef.current;
        if (!host || !container) return;
        host.innerHTML = "";

        const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        const availableWidth = Math.max(
          260,
          Math.min(container.clientWidth - 24, 860),
        );

        for (let pageNum = 1; pageNum <= total; pageNum += 1) {
          if (cancelled) break;
          const page = await pdfDoc.getPage(pageNum);
          const unscaledViewport = page.getViewport({ scale: 1 });
          const fitScale = (availableWidth / unscaledViewport.width) * zoom;
          const cssViewport = page.getViewport({ scale: fitScale });
          const renderViewport = page.getViewport({ scale: fitScale * dpr });

          const pageWrap = document.createElement("div");
          pageWrap.className = "vault-pdf-page-card";

          const canvas = document.createElement("canvas");
          canvas.width = Math.floor(renderViewport.width);
          canvas.height = Math.floor(renderViewport.height);
          canvas.style.width = `${Math.floor(cssViewport.width)}px`;
          canvas.style.height = `${Math.floor(cssViewport.height)}px`;
          canvas.className = "vault-pdf-canvas";

          const ctx = canvas.getContext("2d");
          if (ctx) {
            await page.render({
              canvasContext: ctx,
              canvas,
              viewport: renderViewport,
            }).promise;
          }

          pageWrap.appendChild(canvas);
          if (total > 1) {
            const label = document.createElement("span");
            label.className = "vault-pdf-page-label";
            label.textContent = `Page ${pageNum} of ${total}`;
            pageWrap.appendChild(label);
          }
          host.appendChild(pageWrap);
        }

        if (!cancelled) {
          setStatus("ready");
        }
      } catch (err) {
        if (!cancelled) {
          setErrorMessage(
            err instanceof Error
              ? err.message
              : "This PDF could not be displayed inline.",
          );
          setStatus("error");
        }
      }
    }

    void renderPdf();

    return () => {
      cancelled = true;
      if (destroyDoc) {
        void destroyDoc().catch(() => {});
      }
    };
  }, [blob, fileUrl, zoom]);

  return (
    <div className="vault-pdf-viewer-shell" ref={containerRef}>
      <div className="vault-pdf-toolbar">
        <span className="vault-pdf-page-counter">
          {status === "loading"
            ? "Rendering PDF..."
            : pageCount > 0
              ? `${pageCount} ${pageCount === 1 ? "page" : "pages"}`
              : filename}
        </span>

        <div className="vault-pdf-zoom-controls">
          <button
            type="button"
            className="vault-pdf-zoom-btn"
            aria-label="Zoom out"
            disabled={zoom <= 0.75}
            onClick={() => setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))}
          >
            -
          </button>
          <span className="vault-pdf-zoom-readout">
            {Math.round(zoom * 100)}%
          </span>
          <button
            type="button"
            className="vault-pdf-zoom-btn"
            aria-label="Zoom in"
            disabled={zoom >= 2.25}
            onClick={() => setZoom((z) => Math.min(2.25, +(z + 0.25).toFixed(2)))}
          >
            +
          </button>
        </div>
      </div>

      {status === "error" ? (
        <div className="vault-pdf-fallback">
          <p>{errorMessage || "Unable to render this PDF inline."}</p>
          <div className="vault-pdf-fallback-actions">
            {online && !blob && (
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="plan-primary-button vault-action-btn"
              >
                Open PDF in new tab ↗
              </a>
            )}
            <a
              href={downloadUrl}
              download={filename}
              className="plan-secondary-button vault-action-btn"
            >
              Download PDF
            </a>
          </div>
        </div>
      ) : (
        <div className="vault-pdf-scroll-area">
          {status === "loading" && (
            <div className="vault-pdf-loading-state">
              Preparing high-clarity PDF pages...
            </div>
          )}
          <div className="vault-pdf-pages-host" ref={pagesHostRef} />
        </div>
      )}
    </div>
  );
}
