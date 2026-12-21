"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatBytes } from "@/lib/quotas";
import { isIosSafariNonStandalone } from "@/lib/offline/registerSw";

export type LinkedOfflineTarget = {
  label: string;
  onSave: () => Promise<boolean>;
};

export type SaveOfflineControlProps = {
  savedAt: string | null;
  fileCount?: number;
  totalBytes?: number;
  online: boolean;
  saving: boolean;
  progressLabel?: string | null;
  onSave: () => Promise<void>;
  onRemove: () => Promise<void>;
  linkedTargets?: LinkedOfflineTarget[];
};

function formatShortSavedTime(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

export default function SaveOfflineControl({
  savedAt,
  fileCount,
  totalBytes,
  online,
  saving,
  progressLabel,
  onSave,
  onRemove,
  linkedTargets = [],
}: SaveOfflineControlProps) {
  const [open, setOpen] = useState(false);
  const [savingLinked, setSavingLinked] = useState(false);
  const [linkedNotice, setLinkedNotice] = useState("");
  const rootRef = useRef<HTMLDivElement>(null);
  const showIosTip = isIosSafariNonStandalone();

  useEffect(() => {
    if (!open) return;
    function onPointerDown(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  async function handleSaveLinked() {
    if (savingLinked || !online || linkedTargets.length === 0) return;
    setSavingLinked(true);
    setLinkedNotice("");
    let okCount = 0;
    for (const target of linkedTargets) {
      const ok = await target.onSave();
      if (ok) okCount += 1;
    }
    setSavingLinked(false);
    setLinkedNotice(
      okCount === linkedTargets.length
        ? "Linked trip items saved offline."
        : `Saved ${okCount} of ${linkedTargets.length} linked items.`,
    );
  }

  const summaryParts = [
    fileCount !== undefined ? `${fileCount} ${fileCount === 1 ? "file" : "files"}` : null,
    totalBytes && totalBytes > 0 ? formatBytes(totalBytes) : null,
  ].filter(Boolean);

  if (!savedAt) {
    return (
      <div className="offline-control" ref={rootRef}>
        <button
          type="button"
          className="plan-secondary-button offline-pill-btn"
          disabled={!online || saving}
          onClick={() => void onSave()}
        >
          {saving ? progressLabel || "Saving offline..." : "Save offline"}
        </button>
      </div>
    );
  }

  return (
    <div className="offline-control" ref={rootRef}>
      <button
        type="button"
        className="plan-secondary-button offline-pill-btn is-saved"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {saving
          ? progressLabel || "Refreshing..."
          : `Saved offline ✓${summaryParts.length ? ` · ${summaryParts.join(" · ")}` : ""}`}
      </button>

      {open && (
        <div className="offline-popover" role="dialog" aria-label="Offline copy details">
          <p className="offline-popover-meta">
            Saved {formatShortSavedTime(savedAt)}
            {summaryParts.length > 0 ? ` · ${summaryParts.join(" · ")}` : ""}
          </p>

          <div className="offline-popover-actions">
            {online && (
              <button
                type="button"
                className="plan-secondary-button vault-small-btn"
                disabled={saving}
                onClick={async () => {
                  await onSave();
                }}
              >
                {saving ? "Refreshing..." : "Refresh offline copy"}
              </button>
            )}
            <button
              type="button"
              className="plan-secondary-button vault-small-btn vault-danger-text"
              disabled={saving}
              onClick={async () => {
                await onRemove();
                setOpen(false);
              }}
            >
              Remove offline copy
            </button>
          </div>

          {online && linkedTargets.length > 0 && (
            <div className="offline-popover-linked">
              <button
                type="button"
                className="plan-secondary-button vault-small-btn"
                disabled={savingLinked}
                onClick={() => void handleSaveLinked()}
              >
                {savingLinked
                  ? "Saving linked trip..."
                  : `Save linked ${linkedTargets.map((t) => t.label).join(" & ")} too`}
              </button>
              {linkedNotice && (
                <p className="offline-popover-note">{linkedNotice}</p>
              )}
            </div>
          )}

          {showIosTip && (
            <p className="offline-popover-tip">
              Tip: Add hiplah to your Home Screen so iOS keeps offline files
              saved for longer trips.{" "}
              <Link href="/install" onClick={() => setOpen(false)}>
                How to install
              </Link>
            </p>
          )}
        </div>
      )}
    </div>
  );
}
