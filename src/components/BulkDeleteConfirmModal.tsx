"use client";

import { useEffect } from "react";

export default function BulkDeleteConfirmModal({
  isOpen,
  title,
  impactSummary,
  reassurance,
  confirmLabel = "Delete permanently",
  deleting = false,
  error = "",
  onCancel,
  onConfirm,
}: {
  isOpen: boolean;
  title: string;
  impactSummary: string;
  reassurance?: string;
  confirmLabel?: string;
  deleting?: boolean;
  error?: string;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !deleting) {
        onCancel();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [deleting, isOpen, onCancel]);

  if (!isOpen) return null;

  return (
    <div
      className="plan-modal-backdrop bulk-confirm-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !deleting) {
          onCancel();
        }
      }}
    >
      <section
        className="plan-modal bulk-confirm-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="bulk-delete-confirm-title"
      >
        <div className="plan-modal-header">
          <div>
            <p className="plan-kicker">CONFIRM DELETE</p>
            <h2 id="bulk-delete-confirm-title">{title}</h2>
          </div>
          <button
            className="plan-icon-button"
            type="button"
            aria-label="Close delete confirmation"
            disabled={deleting}
            onClick={onCancel}
          >
            Close
          </button>
        </div>

        <p className="bulk-confirm-impact">{impactSummary}</p>
        {reassurance && <p className="bulk-confirm-reassurance">{reassurance}</p>}
        {error && (
          <p className="plan-error" role="alert">
            {error}
          </p>
        )}

        <div className="bulk-confirm-actions">
          <button
            type="button"
            className="bulk-confirm-cancel"
            disabled={deleting}
            onClick={onCancel}
          >
            Cancel
          </button>
          <button
            type="button"
            className="bulk-confirm-delete"
            disabled={deleting}
            onClick={onConfirm}
          >
            {deleting ? "Deleting..." : confirmLabel}
          </button>
        </div>
      </section>
    </div>
  );
}
