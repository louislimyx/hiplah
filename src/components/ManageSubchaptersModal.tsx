"use client";

import { useEffect } from "react";
import { formatDateRange } from "@/lib/dates";

export type ManageSubchapterItem = {
  id: string;
  title: string;
  eventDate: string | null;
  endDate: string | null;
  photoCount: number;
  linkedDayNumber: number | null;
};

export default function ManageSubchaptersModal({
  isOpen,
  subchapters,
  selectedIds,
  busy = false,
  onToggle,
  onSelectAll,
  onClear,
  onClose,
  onDelete,
}: {
  isOpen: boolean;
  subchapters: ManageSubchapterItem[];
  selectedIds: Set<string>;
  busy?: boolean;
  onToggle: (id: string) => void;
  onSelectAll: () => void;
  onClear: () => void;
  onClose: () => void;
  onDelete: () => void;
}) {
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !busy) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [busy, isOpen, onClose]);

  if (!isOpen) return null;

  const selectedCount = selectedIds.size;
  const allSelected =
    subchapters.length > 0 && selectedCount >= subchapters.length;

  return (
    <div
      className="plan-modal-backdrop plan-create-unified-backdrop"
      role="presentation"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget && !busy) {
          onClose();
        }
      }}
    >
      <section
        className="plan-modal plan-create-unified-modal manage-subchapters-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="manage-subchapters-title"
      >
        <div className="plan-create-modal-sticky-head">
          <div className="plan-modal-header">
            <div>
              <p className="plan-kicker">SUBCHAPTERS</p>
              <h2 id="manage-subchapters-title">Manage subchapters</h2>
            </div>
            <button
              className="plan-icon-button"
              type="button"
              aria-label="Close manage subchapters"
              disabled={busy}
              onClick={onClose}
            >
              Close
            </button>
          </div>

          <div className="manage-subchapters-toolbar">
            <span aria-live="polite">
              {selectedCount} of {subchapters.length} selected
            </span>
            <div className="manage-subchapters-toolbar-actions">
              <button
                type="button"
                disabled={busy || allSelected || subchapters.length === 0}
                onClick={onSelectAll}
              >
                Select all
              </button>
              <button
                type="button"
                disabled={busy || selectedCount === 0}
                onClick={onClear}
              >
                Clear
              </button>
            </div>
          </div>
        </div>

        <div className="plan-create-modal-body manage-subchapters-list">
          {subchapters.map((subchapter) => {
            const isSelected = selectedIds.has(subchapter.id);
            const dateLabel = formatDateRange(
              subchapter.eventDate,
              subchapter.endDate,
              "Undated",
            );
            return (
              <label
                key={subchapter.id}
                className={`manage-subchapter-row ${isSelected ? "is-selected" : ""}`}
              >
                <input
                  type="checkbox"
                  checked={isSelected}
                  disabled={busy}
                  onChange={() => onToggle(subchapter.id)}
                />
                <div className="manage-subchapter-copy">
                  <strong>
                    {subchapter.linkedDayNumber
                      ? `D${subchapter.linkedDayNumber} · `
                      : ""}
                    {subchapter.title}
                  </strong>
                  <span>{dateLabel}</span>
                </div>
                <span className="manage-subchapter-count">
                  {subchapter.photoCount}{" "}
                  {subchapter.photoCount === 1 ? "photo" : "photos"}
                </span>
              </label>
            );
          })}
        </div>

        <div className="plan-create-modal-sticky-foot">
          <button type="button" disabled={busy} onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="bulk-action-delete"
            disabled={busy || selectedCount === 0}
            onClick={onDelete}
          >
            Delete ({selectedCount})
          </button>
        </div>
      </section>
    </div>
  );
}
