"use client";

export default function BulkActionBar({
  selectedCount,
  totalCount,
  entityLabel = "items",
  busy = false,
  onSelectAll,
  onClear,
  onCancel,
  onDelete,
}: {
  selectedCount: number;
  totalCount: number;
  entityLabel?: string;
  busy?: boolean;
  onSelectAll: () => void;
  onClear: () => void;
  onCancel: () => void;
  onDelete: () => void;
}) {
  const allSelected = totalCount > 0 && selectedCount >= totalCount;

  return (
    <div
      className="bulk-action-bar"
      role="region"
      aria-label={`Bulk actions for ${entityLabel}`}
    >
      <div className="bulk-action-bar-left">
        <strong className="bulk-action-count" aria-live="polite">
          {selectedCount} selected
        </strong>
        {allSelected ? (
          <button
            type="button"
            className="bulk-action-link"
            disabled={busy || selectedCount === 0}
            onClick={onClear}
          >
            Clear
          </button>
        ) : (
          <button
            type="button"
            className="bulk-action-link"
            disabled={busy || totalCount === 0}
            onClick={onSelectAll}
          >
            Select all
          </button>
        )}
        {selectedCount > 0 && !allSelected && (
          <button
            type="button"
            className="bulk-action-link"
            disabled={busy}
            onClick={onClear}
          >
            Clear
          </button>
        )}
      </div>

      <div className="bulk-action-bar-right">
        <button
          type="button"
          className="bulk-action-cancel"
          disabled={busy}
          onClick={onCancel}
        >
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
    </div>
  );
}
