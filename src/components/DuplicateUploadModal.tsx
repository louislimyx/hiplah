"use client";

/* eslint-disable @next/next/no-img-element */

import { useCallback, useEffect, useState } from "react";
import { convertHeicToJpeg, isHeicFile } from "@/lib/heic-client";

export type DuplicateUploadCandidate = {
  id: string;
  file: File;
  uploadFileName: string;
  exactHashMatch: boolean;
  existingPhoto?: {
    position: number;
    filename: string | null;
    displayUrl: string;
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
  const [previewSources, setPreviewSources] = useState<Record<string, string>>(
    {},
  );
  const [lightbox, setLightbox] = useState<{
    duplicateId: string;
    side: "existing" | "new";
  } | null>(null);

  const enlargedDuplicate = lightbox
    ? duplicates.find((duplicate) => duplicate.id === lightbox.duplicateId)
    : undefined;

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (lightbox) {
        event.stopPropagation();
        setLightbox(null);
      } else {
        onClose();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [lightbox, onClose]);

  const setPreviewSource = useCallback((
    id: string,
    side: "existing" | "new",
    source: string,
  ) => {
    setPreviewSources((current) => ({
      ...current,
      [`${id}:${side}`]: source,
    }));
  }, []);

  function openLightbox(
    duplicateId: string,
    side: "existing" | "new",
  ) {
    setLightbox({ duplicateId, side });
  }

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
          <button
            type="button"
            onClick={() => {
              setLightbox(null);
              onClose();
            }}
            aria-label="Close duplicate photo review"
          >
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
            <button
              type="button"
              onClick={() => {
                setLightbox(null);
                onSkipAll();
              }}
            >
              Skip all duplicates
            </button>
            <button
              type="button"
              onClick={() => {
                setLightbox(null);
                onUploadAllCopies();
              }}
            >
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
                      <button
                        type="button"
                        className="duplicate-upload-preview"
                        aria-label="Enlarge existing photo"
                        onClick={() => openLightbox(duplicate.id, "existing")}
                      >
                        <img
                          src={duplicate.existingPhoto.displayUrl}
                          alt={`Existing photo ${duplicate.existingPhoto.position}`}
                        />
                        <span className="duplicate-upload-zoom" aria-hidden="true">
                          Expand
                        </span>
                      </button>
                    ) : duplicate.earlierFile ? (
                      <IncomingPhotoPreview
                        file={duplicate.earlierFile.file}
                        fallbackUrl={null}
                        exactHashMatch={duplicate.exactHashMatch}
                        label="Earlier selected file"
                        previewId={duplicate.id}
                        previewSide="existing"
                        onSource={setPreviewSource}
                        onEnlarge={() => openLightbox(duplicate.id, "existing")}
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
                      fallbackUrl={duplicate.existingPhoto?.displayUrl ?? null}
                      exactHashMatch={duplicate.exactHashMatch}
                      label={`New file ${duplicate.file.name}`}
                      previewId={duplicate.id}
                      previewSide="new"
                      onSource={setPreviewSource}
                      onEnlarge={() => openLightbox(duplicate.id, "new")}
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
                      onClick={() => {
                        if (lightbox?.duplicateId === duplicate.id) {
                          setLightbox(null);
                        }
                        onUploadCopy(duplicate.id);
                      }}
                    >
                      Upload as copy
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (lightbox?.duplicateId === duplicate.id) {
                          setLightbox(null);
                        }
                        onSkip(duplicate.id);
                      }}
                    >
                      Skip
                    </button>
                  </div>
                </div>
              </article>
            ))}
        </div>
      </section>
      {lightbox && enlargedDuplicate && (
        <DuplicatePhotoLightbox
          duplicate={enlargedDuplicate}
          side={lightbox.side}
          existingSource={
            previewSources[`${enlargedDuplicate.id}:existing`] ??
            enlargedDuplicate.existingPhoto?.displayUrl ??
            null
          }
          newSource={
            previewSources[`${enlargedDuplicate.id}:new`] ??
            (enlargedDuplicate.exactHashMatch
              ? enlargedDuplicate.existingPhoto?.displayUrl ?? null
              : null)
          }
          onSideChange={(side) =>
            setLightbox({ duplicateId: enlargedDuplicate.id, side })
          }
          onClose={() => setLightbox(null)}
        />
      )}
    </div>
  );
}

function IncomingPhotoPreview({
  file,
  fallbackUrl,
  exactHashMatch,
  label,
  previewId,
  previewSide,
  onSource,
  onEnlarge,
}: {
  file: File;
  fallbackUrl: string | null;
  exactHashMatch: boolean;
  label: string;
  previewId: string;
  previewSide: "existing" | "new";
  onSource: (
    id: string,
    side: "existing" | "new",
    source: string,
  ) => void;
  onEnlarge: () => void;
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
          onSource(previewId, previewSide, originalUrl);
          setSameImageFallback(false);
        }
        return;
      }

      const isSafari = /^((?!chrome|android).)*safari/i.test(navigator.userAgent);
      if (isSafari) {
        originalUrl = URL.createObjectURL(file);
        if (!cancelled) {
          setSource(originalUrl);
          onSource(previewId, previewSide, originalUrl);
          setSameImageFallback(false);
        }
        return;
      }

      try {
        const converted = await convertHeicToJpeg(file);
        if (cancelled) return;
        convertedUrl = URL.createObjectURL(converted);
        setSource(convertedUrl);
        onSource(previewId, previewSide, convertedUrl);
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
  }, [fallbackUrl, file, onSource, previewId, previewSide]);

  if (source && !failed) {
    return (
      <button
        type="button"
        className="duplicate-upload-preview"
        aria-label={`Enlarge ${label.toLowerCase()}`}
        onClick={onEnlarge}
      >
        <img
          src={source}
          alt={label}
          onError={() => {
            if (exactHashMatch && fallbackUrl && source !== fallbackUrl) {
              setSource(fallbackUrl);
              onSource(previewId, previewSide, fallbackUrl);
              setSameImageFallback(true);
            } else {
              setFailed(true);
            }
          }}
        />
        {sameImageFallback && <small>Same image</small>}
        <span className="duplicate-upload-zoom" aria-hidden="true">Expand</span>
      </button>
    );
  }

  return (
    <span className="duplicate-upload-preview duplicate-upload-preview-fallback">
      {failed ? "Preview unavailable" : "Preparing preview..."}
    </span>
  );
}

function DuplicatePhotoLightbox({
  duplicate,
  side,
  existingSource,
  newSource,
  onSideChange,
  onClose,
}: {
  duplicate: DuplicateUploadCandidate;
  side: "existing" | "new";
  existingSource: string | null;
  newSource: string | null;
  onSideChange: (side: "existing" | "new") => void;
  onClose: () => void;
}) {
  const source = side === "existing" ? existingSource : newSource;
  const filename =
    side === "existing"
      ? duplicate.existingPhoto?.filename ??
        duplicate.earlierFile?.file.name ??
        "Existing photo"
      : duplicate.file.name;
  const title =
    side === "existing"
      ? duplicate.existingPhoto
        ? `Existing - Photo ${duplicate.existingPhoto.position}`
        : "Existing - Earlier selection"
      : "New file";

  return (
    <div
      className="duplicate-photo-lightbox"
      role="dialog"
      aria-modal="true"
      aria-labelledby="duplicate-photo-lightbox-title"
      onClick={onClose}
    >
      <div
        className="duplicate-photo-lightbox-shell"
        onClick={(event) => event.stopPropagation()}
      >
        <header>
          <div>
            <strong id="duplicate-photo-lightbox-title">{title}</strong>
            <span>{filename}</span>
          </div>
          <button type="button" onClick={onClose} aria-label="Close enlarged photo">
            ×
          </button>
        </header>
        <div className="duplicate-photo-lightbox-image">
          {source ? <img src={source} alt={`${title}: ${filename}`} /> : <p>Preparing preview...</p>}
        </div>
        <div className="duplicate-photo-lightbox-toggle" aria-label="Choose photo">
          <button
            type="button"
            className={side === "existing" ? "is-active" : ""}
            onClick={() => onSideChange("existing")}
          >
            Existing
          </button>
          <button
            type="button"
            className={side === "new" ? "is-active" : ""}
            onClick={() => onSideChange("new")}
          >
            New file
          </button>
        </div>
      </div>
    </div>
  );
}
