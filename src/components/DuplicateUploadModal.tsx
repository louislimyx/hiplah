"use client";

/* eslint-disable @next/next/no-img-element */

import { useEffect, useState } from "react";
import { convertHeicToJpeg, isHeicFile } from "@/lib/heic-client";

export type DuplicateUploadCandidate = {
  id: string;
  file: File;
  uploadFileName: string;
  exactHashMatch: boolean;
  existingPhoto?: {
    position: number;
    filename: string | null;
    thumbnailUrl: string;
  };
  earlierFile?: {
    file: File;
    label: string;
  };
};

export default function DuplicateUploadModal({
  duplicates,
  uploadingCount,
  error,
  onClose,
  onUploadCopy,
  onSkip,
  onUploadAllCopies,
  onSkipAll,
}: {
  duplicates: DuplicateUploadCandidate[];
  uploadingCount: number;
  error: string;
  onClose: () => void;
  onUploadCopy: (id: string) => void;
  onSkip: (id: string) => void;
  onUploadAllCopies: () => void;
  onSkipAll: () => void;
}) {
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

  return (
    <div className="duplicate-upload-backdrop" role="presentation">
      <section
        className="duplicate-upload-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="duplicate-upload-title"
      >
        <header className="duplicate-upload-header">
          <div>
            <p className="chapter-kicker">Review your selection</p>
            <h2 id="duplicate-upload-title">Duplicate photos found</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Close duplicate photo review">
            ×
          </button>
        </header>
        <p className="duplicate-upload-intro">
          {uploadingCount > 0 &&
            `${uploadingCount} new ${
              uploadingCount === 1 ? "photo is" : "photos are"
            } uploading. `}
          Compare each pair. Choose copy or skip.
        </p>
        {duplicates.length >= 2 && (
          <div className="duplicate-upload-bulk">
            <button type="button" onClick={onSkipAll}>
              Skip all duplicates
            </button>
            <button type="button" onClick={onUploadAllCopies}>
              Upload all as copies
            </button>
          </div>
        )}
        {error && <p className="duplicate-upload-error" role="alert">{error}</p>}

        <div className="duplicate-upload-list">
          {duplicates.map((duplicate) => (
            <article className="duplicate-upload-item" key={duplicate.id}>
                <div className="duplicate-upload-pair">
                  <figure>
                    {duplicate.existingPhoto ? (
                      <span className="duplicate-upload-preview">
                        <img
                          src={duplicate.existingPhoto.thumbnailUrl}
                          alt={`Existing photo ${duplicate.existingPhoto.position}`}
                        />
                      </span>
                    ) : duplicate.earlierFile ? (
                      <IncomingPhotoPreview
                        file={duplicate.earlierFile.file}
                        fallbackUrl={null}
                        exactHashMatch={duplicate.exactHashMatch}
                        label="Earlier selected file"
                      />
                    ) : (
                      <div className="duplicate-upload-preview-fallback">Preview unavailable</div>
                    )}
                    <figcaption>
                      <strong>Existing</strong>
                      <span>
                        {duplicate.existingPhoto
                          ? `Photo ${duplicate.existingPhoto.position}`
                          : duplicate.earlierFile?.label ?? "Earlier file"}
                        {" · "}
                        {duplicate.existingPhoto?.filename ??
                          duplicate.earlierFile?.file.name ??
                          "Existing photo"}
                      </span>
                    </figcaption>
                  </figure>
                  <figure>
                    <IncomingPhotoPreview
                      file={duplicate.file}
                      fallbackUrl={duplicate.existingPhoto?.thumbnailUrl ?? null}
                      exactHashMatch={duplicate.exactHashMatch}
                      label={`New file ${duplicate.file.name}`}
                    />
                    <figcaption>
                      <strong>New file</strong>
                      <span>{duplicate.file.name}</span>
                    </figcaption>
                  </figure>
                </div>
                <div className="duplicate-upload-decision">
                  <p>Upload as: {duplicate.uploadFileName}</p>
                  <div className="duplicate-upload-card-actions" aria-label={`Action for ${duplicate.file.name}`}>
                    <button
                      type="button"
                      onClick={() => onUploadCopy(duplicate.id)}
                    >
                      Upload as copy
                    </button>
                    <button
                      type="button"
                      onClick={() => onSkip(duplicate.id)}
                    >
                      Skip
                    </button>
                  </div>
                </div>
              </article>
            ))}
        </div>
      </section>
    </div>
  );
}

function IncomingPhotoPreview({
  file,
  fallbackUrl,
  exactHashMatch,
  label,
}: {
  file: File;
  fallbackUrl: string | null;
  exactHashMatch: boolean;
  label: string;
}) {
  const [source, setSource] = useState<string | null>(
    exactHashMatch ? fallbackUrl : null,
  );
  const [sameImageFallback, setSameImageFallback] = useState(
    Boolean(exactHashMatch && fallbackUrl),
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    let originalUrl: string | null = null;
    let convertedUrl: string | null = null;

    async function preparePreview() {
      if (!isHeicFile(file)) {
        originalUrl = URL.createObjectURL(file);
        if (!cancelled) {
          setSource(originalUrl);
          setSameImageFallback(false);
        }
        return;
      }

      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
      if (isSafari) {
        originalUrl = URL.createObjectURL(file);
        if (!cancelled) {
          setSource(originalUrl);
          setSameImageFallback(false);
        }
        return;
      }

      try {
        const converted = await convertHeicToJpeg(file);
        if (cancelled) return;
        convertedUrl = URL.createObjectURL(converted);
        setSource(convertedUrl);
        setSameImageFallback(false);
      } catch {
        if (!cancelled && !fallbackUrl) setFailed(true);
      }
    }

    void preparePreview();
    return () => {
      cancelled = true;
      if (originalUrl) URL.revokeObjectURL(originalUrl);
      if (convertedUrl) URL.revokeObjectURL(convertedUrl);
    };
  }, [fallbackUrl, file]);

  if (source && !failed) {
    return (
      <span className="duplicate-upload-preview">
        <img
          src={source}
          alt={label}
          onError={() => {
            if (exactHashMatch && fallbackUrl && source !== fallbackUrl) {
              setSource(fallbackUrl);
              setSameImageFallback(true);
            } else {
              setFailed(true);
            }
          }}
        />
        {sameImageFallback && <small>Same image</small>}
      </span>
    );
  }

  return (
    <span className="duplicate-upload-preview duplicate-upload-preview-fallback">
      {failed ? "Preview unavailable" : "Preparing preview..."}
    </span>
  );
}
