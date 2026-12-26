"use client";

import { useEffect, useRef, useState } from "react";
import {
  BINARY_FETCH_TIMEOUT_MS,
  fetchWithTimeout,
} from "@/lib/offline/fetchUtils";

type PdfRenderStatus = "loading" | "ready" | "error";

const INITIAL_PAGE_BATCH = 5;
const PAGE_BATCH_STEP = 5;
const MAX_INLINE_PAGES = 25;
const MAX_CANVAS_PIXELS = 4_000_000;
const MAX_CANVAS_DIM = 2400;

type PdfDocumentProxy = {
  numPages: number;
  getPage: (pageNumber: number) => Promise<{
    getViewport: (opts: { scale: number }) => { width: number; height: number };
    render: (opts: {
      canvasContext: CanvasRenderingContext2D;
      canvas: HTMLCanvasElement;
      viewport: { width: number; height: number };
    }) => { promise: Promise<void>; cancel: () => void };
    cleanup?: () => void;
  }>;
  destroy: () => Promise<void>;
};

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

function isCancelledError(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const name = "name" in err ? String((err as { name?: unknown }).name) : "";
  return name === "RenderingCancelledException";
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
  const pdfDocRef = useRef<PdfDocumentProxy | null>(null);
  const activeRenderTaskRef = useRef<{ cancel: () => void } | null>(null);
  const [status, setStatus] = useState<PdfRenderStatus>("loading");
  const [docVersion, setDocVersion] = useState(0);
  const [pageCount, setPageCount] = useState(0);
  const [visibleLimit, setVisibleLimit] = useState(INITIAL_PAGE_BATCH);
  const [renderedCount, setRenderedCount] = useState(0);
  const [renderingMore, setRenderingMore] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [errorMessage, setErrorMessage] = useState("");

  // 1. Load PDF document once per blob/fileUrl change (pdfjs-dist stays dynamically imported)
  useEffect(() => {
    let cancelled = false;
    let destroyTask: (() => Promise<void>) | null = null;

    async function loadPdfDocument() {
      setStatus("loading");
      setErrorMessage("");
      setPageCount(0);
      setRenderedCount(0);
      setVisibleLimit(INITIAL_PAGE_BATCH);
      pdfDocRef.current = null;
      if (pagesHostRef.current) {
        pagesHostRef.current.innerHTML = "";
      }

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
        destroyTask = () => loadingTask.destroy();
        const pdfDoc = (await loadingTask.promise) as unknown as PdfDocumentProxy;

        if (cancelled) {
          await loadingTask.destroy();
          return;
        }

        pdfDocRef.current = pdfDoc;
        setPageCount(pdfDoc.numPages);
        setDocVersion((v) => v + 1);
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

    void loadPdfDocument();

    return () => {
      cancelled = true;
      if (activeRenderTaskRef.current) {
        try {
          activeRenderTaskRef.current.cancel();
        } catch {
          // Ignore cancellation errors
        }
        activeRenderTaskRef.current = null;
      }
      pdfDocRef.current = null;
      if (destroyTask) {
        void destroyTask().catch(() => {});
      }
    };
  }, [blob, fileUrl]);

  // 2. Render bounded pages incrementally with clamped canvas pixel dimensions
  useEffect(() => {
    const pdfDoc = pdfDocRef.current;
    const host = pagesHostRef.current;
    const container = containerRef.current;
    if (!pdfDoc || !host || !container || docVersion === 0) return;

    let cancelled = false;
    const total = pdfDoc.numPages;
    const targetPages = Math.min(total, visibleLimit, MAX_INLINE_PAGES);

    async function renderPages() {
      if (renderedCount === 0) {
        setStatus("loading");
      } else {
        setRenderingMore(true);
      }

      try {
        host!.innerHTML = "";
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        const availableWidth = Math.max(
          260,
          Math.min(container!.clientWidth - 24, 860),
        );

        for (let pageNum = 1; pageNum <= targetPages; pageNum += 1) {
          if (cancelled) break;
          const page = await pdfDoc!.getPage(pageNum);
          if (cancelled) {
            page.cleanup?.();
            break;
          }

          const unscaledViewport = page.getViewport({ scale: 1 });
          const fitScale = (availableWidth / unscaledViewport.width) * zoom;
          const cssViewport = page.getViewport({ scale: fitScale });

          // Clamp physical canvas dimensions & total pixels to prevent mobile OOM
          const rawRenderScale = fitScale * dpr;
          const rawWidth = Math.max(1, unscaledViewport.width * rawRenderScale);
          const rawHeight = Math.max(1, unscaledViewport.height * rawRenderScale);
          const dimClamp = Math.min(
            1,
            MAX_CANVAS_DIM / rawWidth,
            MAX_CANVAS_DIM / rawHeight,
          );
          const areaClamp = Math.min(
            1,
            Math.sqrt(MAX_CANVAS_PIXELS / (rawWidth * rawHeight)),
          );
          const safeRenderScale = rawRenderScale * Math.min(dimClamp, areaClamp);
          const renderViewport = page.getViewport({ scale: safeRenderScale });

          const pageWrap = document.createElement("div");
          pageWrap.className = "vault-pdf-page-card";

          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.floor(renderViewport.width));
          canvas.height = Math.max(1, Math.floor(renderViewport.height));
          canvas.style.width = `${Math.max(1, Math.floor(cssViewport.width))}px`;
          canvas.style.height = `${Math.max(1, Math.floor(cssViewport.height))}px`;
          canvas.className = "vault-pdf-canvas";

          const ctx = canvas.getContext("2d");
          if (ctx) {
            const renderTask = page.render({
              canvasContext: ctx,
              canvas,
              viewport: renderViewport,
            });
            activeRenderTaskRef.current = renderTask;
            try {
              await renderTask.promise;
            } finally {
              if (activeRenderTaskRef.current === renderTask) {
                activeRenderTaskRef.current = null;
              }
            }
          }

          page.cleanup?.();
          if (cancelled) break;

          pageWrap.appendChild(canvas);
          if (total > 1) {
            const label = document.createElement("span");
            label.className = "vault-pdf-page-label";
            label.textContent = `Page ${pageNum} of ${total}`;
            pageWrap.appendChild(label);
          }
          host!.appendChild(pageWrap);
          setRenderedCount(pageNum);
        }

        if (!cancelled) {
          setStatus("ready");
          setRenderingMore(false);
        }
      } catch (err) {
        if (cancelled || isCancelledError(err)) return;
        setErrorMessage(
          err instanceof Error
            ? err.message
            : "This PDF could not be displayed inline.",
        );
        setStatus("error");
        setRenderingMore(false);
      }
    }

    void renderPages();

    return () => {
      cancelled = true;
      if (activeRenderTaskRef.current) {
        try {
          activeRenderTaskRef.current.cancel();
        } catch {
          // Ignore cancellation errors
        }
        activeRenderTaskRef.current = null;
      }
    };
  }, [docVersion, visibleLimit, zoom]); // eslint-disable-line react-hooks/exhaustive-deps

  const inlineCap = Math.min(pageCount, MAX_INLINE_PAGES);
  const canLoadMore = status === "ready" && renderedCount < inlineCap;
  const exceedsInlineCap = status === "ready" && pageCount > MAX_INLINE_PAGES && renderedCount >= MAX_INLINE_PAGES;

  return (
    <div className="vault-pdf-viewer-shell" ref={containerRef}>
      <div className="vault-pdf-toolbar">
        <span className="vault-pdf-page-counter">
          {status === "loading"
            ? "Rendering PDF..."
            : pageCount > 0
              ? renderedCount < pageCount
                ? `Showing ${renderedCount} of ${pageCount} pages`
                : `${pageCount} ${pageCount === 1 ? "page" : "pages"}`
              : filename}
        </span>

        <div className="vault-pdf-zoom-controls">
          <button
            type="button"
            className="vault-pdf-zoom-btn"
            aria-label="Zoom out"
            disabled={zoom <= 0.75}
            onClick={() =>
              setZoom((z) => Math.max(0.75, +(z - 0.25).toFixed(2)))
            }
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
            onClick={() =>
              setZoom((z) => Math.min(2.25, +(z + 0.25).toFixed(2)))
            }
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

          {canLoadMore && (
            <div className="vault-pdf-fallback">
              <button
                type="button"
                className="plan-secondary-button vault-action-btn"
                disabled={renderingMore}
                onClick={() =>
                  setVisibleLimit((curr) =>
                    Math.min(inlineCap, curr + PAGE_BATCH_STEP),
                  )
                }
              >
                {renderingMore
                  ? "Loading pages..."
                  : `Load more pages (${Math.min(PAGE_BATCH_STEP, inlineCap - renderedCount)} more)`}
              </button>
            </div>
          )}

          {exceedsInlineCap && (
            <div className="vault-pdf-fallback">
              <p>
                Showing first {MAX_INLINE_PAGES} of {pageCount} pages inline to
                keep memory usage smooth on mobile.
              </p>
              <div className="vault-pdf-fallback-actions">
                <a
                  href={downloadUrl}
                  download={filename}
                  className="plan-primary-button vault-action-btn"
                >
                  Download full PDF
                </a>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
