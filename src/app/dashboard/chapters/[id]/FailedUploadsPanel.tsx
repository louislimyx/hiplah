"use client";

/* eslint-disable @next/next/no-img-element */

import { useState } from "react";

export type FailedUpload = {
  id: string;
  file: File;
  uploadFileName: string;
  fileHash: string | null;
  lastModified: number;
  selectionIndex: number;
  previewUrl: string;
  targetChapterId: string;
  errorMessage: string;
  retrying: boolean;
};

export default function FailedUploadsPanel({
  uploads,
  onRetry,
  onRetryAll,
  onDismiss,
  onClear,
}: {
  uploads: FailedUpload[];
  onRetry: (upload: FailedUpload) => void;
  onRetryAll: (uploads: FailedUpload[]) => void;
  onDismiss: (id: string) => void;
  onClear: () => void;
}) {
  if (uploads.length === 0) return null;
  const retryingAny = uploads.some((upload) => upload.retrying);

  return (
    <section className="failed-uploads-panel" aria-label="Failed uploads" aria-live="polite">
      <header>
        <div>
          <p className="chapter-kicker">Failed Uploads</p>
          <h3>{uploads.length} {uploads.length === 1 ? "upload failed" : "uploads failed"}</h3>
        </div>
        <div className="failed-uploads-actions">
          <button
            type="button"
            disabled={retryingAny}
            onClick={() => onRetryAll(uploads)}
          >
            {retryingAny ? "Retrying..." : "Retry All"}
          </button>
          <button type="button" disabled={retryingAny} onClick={onClear}>
            Clear
          </button>
        </div>
      </header>
      <div className="failed-uploads-list">
        {uploads.map((upload) => (
          <FailedUploadItem
            key={upload.id}
            upload={upload}
            retryDisabled={retryingAny}
            onRetry={() => onRetry(upload)}
            onDismiss={() => onDismiss(upload.id)}
          />
        ))}
      </div>
    </section>
  );
}

function FailedUploadItem({
  upload,
  retryDisabled,
  onRetry,
  onDismiss,
}: {
  upload: FailedUpload;
  retryDisabled: boolean;
  onRetry: () => void;
  onDismiss: () => void;
}) {
  const [previewFailed, setPreviewFailed] = useState(false);

  return (
    <article className="failed-upload-item">
      <div className="failed-upload-preview">
        {!previewFailed ? (
          <img
            src={upload.previewUrl}
            alt=""
            onError={() => setPreviewFailed(true)}
          />
        ) : (
          <span>HEIC</span>
        )}
      </div>
      <div className="failed-upload-copy">
        <strong>{upload.uploadFileName}</strong>
        <small>{formatFileSize(upload.file.size)}</small>
        <p>{upload.errorMessage}</p>
      </div>
      <div className="failed-upload-item-actions">
        <button type="button" disabled={retryDisabled} onClick={onRetry}>
          {upload.retrying ? "Retrying..." : "Retry"}
        </button>
        <button type="button" disabled={upload.retrying} onClick={onDismiss}>
          Dismiss
        </button>
      </div>
    </article>
  );
}

function formatFileSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
