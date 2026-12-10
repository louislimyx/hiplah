"use client";

import Image from "next/image";
import QRCode from "qrcode";
import { createPortal } from "react-dom";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";

interface ShareQrModalProps {
  isOpen: boolean;
  onClose: () => void;
  url: string;
  title?: string;
  linkCopied?: boolean;
}

type GeneratedQr = {
  blob: Blob;
  file: File;
  filename: string;
  imageUrl: string;
  sourceUrl: string;
};

const CARD_WIDTH = 1080;
const CARD_HEIGHT = 1320;
const QR_SIZE = 820;
const CARD_COLOR = "#f5f0e8";
const INK_COLOR = "#1c1917";

export default function ShareQrModal({
  isOpen,
  onClose,
  url,
  title = "Shared on hiplah",
  linkCopied = false,
}: ShareQrModalProps) {
  const isClient = useSyncExternalStore(
    subscribeToClient,
    getClientSnapshot,
    getServerSnapshot,
  );
  const [generated, setGenerated] = useState<GeneratedQr | null>(null);
  const [generationError, setGenerationError] = useState("");
  const [feedback, setFeedback] = useState("");
  const [primaryFeedback, setPrimaryFeedback] = useState("");
  const [canShareFile, setCanShareFile] = useState(false);
  const feedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const primaryFeedbackTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const currentImageUrl = useRef("");
  const generatedForUrl = generated?.sourceUrl === url;

  useEffect(() => {
    if (!isOpen || !url) return;

    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      setGenerationError("");
      setFeedback("");
      setPrimaryFeedback("");
      setCanShareFile(false);
    });

    void generateQrPng(url, title)
      .then((result) => {
        if (!active) {
          URL.revokeObjectURL(result.imageUrl);
          return;
        }
        const previousImageUrl = currentImageUrl.current;
        currentImageUrl.current = result.imageUrl;
        setGenerated(result);
        setCanShareFile(supportsFileShare(result.file));
        if (previousImageUrl && previousImageUrl !== result.imageUrl) {
          requestAnimationFrame(() => URL.revokeObjectURL(previousImageUrl));
        }
      })
      .catch((error) => {
        if (!active) return;
        setGenerated(null);
        setCanShareFile(false);
        setGenerationError(
          error instanceof Error ? error.message : "Unable to create the QR code.",
        );
      });

    return () => {
      active = false;
    };
  }, [isOpen, title, url]);

  useEffect(() => {
    if (!isOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    return () => {
      if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
      if (primaryFeedbackTimer.current) clearTimeout(primaryFeedbackTimer.current);
      if (currentImageUrl.current) URL.revokeObjectURL(currentImageUrl.current);
    };
  }, []);

  if (!isOpen || !isClient) return null;

  function showFeedback(message: string) {
    setFeedback(message);
    setPrimaryFeedback("");
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    if (primaryFeedbackTimer.current) clearTimeout(primaryFeedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(""), 2200);
  }

  function showQrCopied() {
    setFeedback("QR copied");
    setPrimaryFeedback("QR copied");
    if (feedbackTimer.current) clearTimeout(feedbackTimer.current);
    if (primaryFeedbackTimer.current) clearTimeout(primaryFeedbackTimer.current);
    feedbackTimer.current = setTimeout(() => setFeedback(""), 2000);
    primaryFeedbackTimer.current = setTimeout(() => setPrimaryFeedback(""), 2000);
  }

  async function handleShareQr() {
    if (!generatedForUrl || !generated) return;

    if (canShareFile) {
      try {
        await navigator.share({ files: [generated.file] });
      } catch (error) {
        if (!isAbortError(error)) {
          showFeedback("Unable to share QR code.");
        }
      }
      return;
    }

    if (
      typeof ClipboardItem !== "undefined" &&
      navigator.clipboard?.write
    ) {
      try {
        await navigator.clipboard.write([
          new ClipboardItem({ "image/png": generated.blob }),
        ]);
        showQrCopied();
        return;
      } catch {
        downloadQr(generated.imageUrl, generated.filename);
        showFeedback("QR saved");
        return;
      }
    }

    downloadQr(generated.imageUrl, generated.filename);
    showFeedback("QR saved");
  }

  function handleSaveQr() {
    if (!generatedForUrl || !generated) return;
    downloadQr(generated.imageUrl, generated.filename);
    showFeedback("QR saved");
  }

  return createPortal(
    <div className="share-qr-backdrop" onClick={onClose}>
      <section
        className="share-qr-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="share-qr-title"
        onClick={(event) => event.stopPropagation()}
      >
        {linkCopied && (
          <p className="share-qr-copied" role="status">Link copied</p>
        )}
        <button
          className="share-qr-close"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
          aria-label="Close QR code"
        >
          <span aria-hidden="true">×</span>
        </button>
        <h2 id="share-qr-title" className="sr-only">Share QR code</h2>

        <div
          className="share-qr-card"
          onClick={(event) => event.stopPropagation()}
        >
          {generatedForUrl ? (
            <Image
              src={generated.imageUrl}
              alt={`QR code for ${title}`}
              width={CARD_WIDTH}
              height={CARD_HEIGHT}
              unoptimized
              priority
            />
          ) : generationError ? (
            <div className="share-qr-status" role="alert">{generationError}</div>
          ) : (
            <div className="share-qr-status" role="status">Creating QR code...</div>
          )}
        </div>

        <div
          className="share-qr-actions"
          onClick={(event) => event.stopPropagation()}
        >
          <button
            className="share-qr-primary"
            type="button"
            onClick={() => void handleShareQr()}
            disabled={!generatedForUrl}
          >
            {primaryFeedback || (canShareFile ? "Send QR" : "Copy QR")}
          </button>
          <button
            type="button"
            onClick={handleSaveQr}
            disabled={!generatedForUrl}
          >
            Save QR
          </button>
        </div>
        <button
          className="share-qr-link"
          type="button"
          onClick={(event) => {
            event.stopPropagation();
            void copyLink(url)
              .then(() => showFeedback("Link copied"))
              .catch(() => showFeedback("Unable to copy link."));
          }}
        >
          Copy link
        </button>
        <p className="share-qr-feedback" aria-live="polite">{feedback}</p>
      </section>
    </div>,
    document.body,
  );
}

function subscribeToClient() {
  return () => {};
}

function getClientSnapshot() {
  return true;
}

function getServerSnapshot() {
  return false;
}

function supportsFileShare(file: File) {
  if (
    typeof navigator === "undefined" ||
    typeof navigator.share !== "function" ||
    typeof navigator.canShare !== "function"
  ) {
    return false;
  }

  try {
    return navigator.canShare({ files: [file] });
  } catch {
    return false;
  }
}

function isAbortError(error: unknown) {
  return error instanceof Error && error.name === "AbortError";
}

function downloadQr(imageUrl: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = imageUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

async function generateQrPng(url: string, title: string): Promise<GeneratedQr> {
  const qrCanvas = document.createElement("canvas");
  await QRCode.toCanvas(qrCanvas, url, {
    errorCorrectionLevel: "M",
    margin: 4,
    width: QR_SIZE,
    color: {
      dark: INK_COLOR,
      light: CARD_COLOR,
    },
  });

  const canvas = document.createElement("canvas");
  canvas.width = CARD_WIDTH;
  canvas.height = CARD_HEIGHT;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create the QR code.");

  context.fillStyle = CARD_COLOR;
  context.fillRect(0, 0, CARD_WIDTH, CARD_HEIGHT);
  context.strokeStyle = "#d8d0c2";
  context.lineWidth = 2;
  context.strokeRect(1, 1, CARD_WIDTH - 2, CARD_HEIGHT - 2);
  context.imageSmoothingEnabled = true;
  context.drawImage(qrCanvas, (CARD_WIDTH - QR_SIZE) / 2, 110, QR_SIZE, QR_SIZE);

  context.fillStyle = INK_COLOR;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.font = "400 54px Georgia, serif";
  context.fillText(
    truncateText(context, title, 900),
    CARD_WIDTH / 2,
    1010,
  );

  context.fillStyle = "#6f675e";
  context.font = "500 25px Arial, sans-serif";
  context.letterSpacing = "5px";
  context.fillText("HIPLAH", CARD_WIDTH / 2, 1140);

  const blob = await canvasToBlob(canvas);
  const filename = makeFilename(title, url);
  return {
    blob,
    file: new File([blob], filename, { type: "image/png" }),
    filename,
    imageUrl: URL.createObjectURL(blob),
    sourceUrl: url,
  };
}

function canvasToBlob(canvas: HTMLCanvasElement) {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (blob) resolve(blob);
      else reject(new Error("Unable to create the QR image."));
    }, "image/png");
  });
}

function makeFilename(title: string, url: string) {
  const source = title.trim() || new URL(url).hostname;
  const slug = source
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return `hiplah-${slug || "share"}-qr.png`;
}

function truncateText(
  context: CanvasRenderingContext2D,
  value: string,
  maxWidth: number,
) {
  if (context.measureText(value).width <= maxWidth) return value;
  const ellipsis = "...";
  let shortened = value;
  while (shortened.length > 1 && context.measureText(shortened + ellipsis).width > maxWidth) {
    shortened = shortened.slice(0, -1);
  }
  return `${shortened.trimEnd()}${ellipsis}`;
}

async function copyLink(value: string) {
  try {
    await navigator.clipboard.writeText(value);
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    if (!copied) throw new Error("Unable to copy link.");
  }
}
