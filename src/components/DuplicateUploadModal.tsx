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
  selectedCount,
  onCancel,
  onContinue,
}: {
  duplicates: DuplicateUploadCandidate[];
  selectedCount: number;
  onCancel: () => void;
  onContinue: (copyIds: string[]) => void;
}) {
  const [choices, setChoices] = useState<Record<string, "copy" | "skip">>({});

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onCancel();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onCancel]);

  const copyIds = duplicates
    .filter((duplicate) => choices[duplicate.id] === "copy")
    .map((duplicate) => duplicate.id);
  const uploadCount = selectedCount - (duplicates.length - copyIds.length);

  function setAll(choice: "copy" | "skip") {
    setChoices(
      Object.fromEntries(duplicates.map((duplicate) => [duplicate.id, choice])),
    );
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
          <button type="button" onClick={onCancel} aria-label="Close duplicate photo review">
            Close
          </button>
        </header>
        <p className="duplicate-upload-intro">
          Compare each pair. Skip it, or upload a renamed copy.
        </p>

        <div className="duplicate-upload-list">
          {duplicates.map((duplicate) => {
            const choice = choices[duplicate.id] ?? "skip";
            return (
              <article className="duplicate-upload-item" key={duplicate.id}>
                <div className="duplicate-upload-pair">
                  <figure>
                    {duplicate.existingPhoto ? (
                      <img
                        src={duplicate.existingPhoto.thumbnailUrl}
                        alt={`Existing photo ${duplicate.existingPhoto.position}`}
                      />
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
                      <strong>
                        {duplicate.existingPhoto
                          ? `Photo ${duplicate.existingPhoto.position}`
                          : duplicate.earlierFile?.label}
                      </strong>
                      <span>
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
                  <p>
                    {choice === "copy"
                      ? `Will upload as: ${duplicate.uploadFileName}`
                      : `Original: ${duplicate.file.name}`}
                  </p>
                  <div className="duplicate-upload-segmented" aria-label={`Action for ${duplicate.file.name}`}>
                    <button
                      type="button"
                      className={choice === "copy" ? "is-active" : ""}
                      aria-pressed={choice === "copy"}
                      onClick={() =>
                        setChoices((current) => ({
                          ...current,
                          [duplicate.id]: "copy",
                        }))
                      }
                    >
                      Upload as copy
                    </button>
                    <button
                      type="button"
                      className={choice === "skip" ? "is-active" : ""}
                      aria-pressed={choice === "skip"}
                      onClick={() =>
                        setChoices((current) => ({
                          ...current,
                          [duplicate.id]: "skip",
                        }))
                      }
                    >
                      Cancel / Skip
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>

        <footer className="duplicate-upload-footer">
          {duplicates.length > 1 && (
            <div className="duplicate-upload-bulk">
              <button type="button" onClick={() => setAll("skip")}>
                Skip all duplicates
              </button>
              <button type="button" onClick={() => setAll("copy")}>
                Upload all as copies
              </button>
            </div>
          )}
          <div className="duplicate-upload-actions">
            <button type="button" onClick={onCancel}>Cancel</button>
            <button
              type="button"
              className="duplicate-upload-primary"
              disabled={uploadCount === 0}
              onClick={() => onContinue(copyIds)}
            >
              {uploadCount === 1 ? "Upload 1 photo" : `Upload ${uploadCount} photos`}
            </button>
          </div>
        </footer>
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
