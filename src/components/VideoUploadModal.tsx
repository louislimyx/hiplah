"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  compressVideoWithMediabunny,
  extractVideoPosterBlob,
  inspectLocalVideoMetadata,
  isWebCodecsSupported,
  putBlobWithProgress,
  type LocalVideoMetadata,
} from "@/lib/clientVideoProcessor";
import { MAX_VIDEO_FILE_SIZE_BYTES, formatBytes } from "@/lib/quotas";
import {
  decideVideoCompressionOutcome,
  formatVideoDuration,
  normalizeVideoMimeType,
  shouldSkipVideoCompressionPrompt,
  type VideoQualityPreset,
} from "@/lib/videoUploadRules";
import type { BuilderPhoto } from "@/app/dashboard/chapters/[id]/ChapterBuilder";

export type VideoUploadCompletion = {
  photo: BuilderPhoto;
  takenAt: string | null;
  fallbackTakenAt: string;
  originalName: string;
};

type ItemRunState =
  | { stage: "ready" }
  | { stage: "compressing"; percent: number }
  | {
      stage: "uploading";
      label: string;
      percent: number;
      savingsNote?: string;
    }
  | { stage: "finalizing"; savingsNote?: string }
  | { stage: "done"; savingsNote?: string }
  | {
      stage: "fallback";
      message: string;
      canUploadOriginal: boolean;
    }
  | { stage: "error"; message: string };

export default function VideoUploadModal({
  open,
  files,
  targetChapterId,
  targetTitle,
  remainingStorageBytes,
  onClose,
  onUploaded,
}: {
  open: boolean;
  files: File[];
  targetChapterId: string;
  targetTitle: string;
  remainingStorageBytes: number;
  onClose: () => void;
  onUploaded: (completed: VideoUploadCompletion[]) => Promise<void> | void;
}) {
  const [inspecting, setInspecting] = useState(true);
  const [items, setItems] = useState<LocalVideoMetadata[]>([]);
  const [preset, setPreset] = useState<VideoQualityPreset>("1080p");
  const [running, setRunning] = useState(false);
  const [globalError, setGlobalError] = useState("");
  const [itemStates, setItemStates] = useState<Record<number, ItemRunState>>(
    {},
  );
  const [fallbackIndex, setFallbackIndex] = useState<number | null>(null);
  const [fallbackMessage, setFallbackMessage] = useState("");
  const [fallbackCanUploadOriginal, setFallbackCanUploadOriginal] =
    useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  const completedRef = useRef<VideoUploadCompletion[]>([]);
  const runQueueRef = useRef<
    (
      mode: "compress" | "original",
      startIndex?: number,
      forceOriginalForStartIndex?: boolean,
      overrideItems?: LocalVideoMetadata[],
    ) => Promise<void>
  >(async () => {});
  const webCodecsSupported = useMemo(() => isWebCodecsSupported(), []);

  useEffect(() => {
    if (!open || files.length === 0) return;
    let active = true;
    completedRef.current = [];

    Promise.all(files.map((file) => inspectLocalVideoMetadata(file)))
      .then((metadataList) => {
        if (!active) return;
        setGlobalError("");
        setFallbackIndex(null);
        setFallbackMessage("");
        setFallbackCanUploadOriginal(false);
        setItems(metadataList);
        const initial: Record<number, ItemRunState> = {};
        metadataList.forEach((_, idx) => {
          initial[idx] = { stage: "ready" };
        });
        setItemStates(initial);
        setInspecting(false);

        if (
          shouldSkipVideoCompressionPrompt(metadataList, remainingStorageBytes)
        ) {
          void runQueueRef.current("original", 0, false, metadataList);
        }
      })
      .catch(() => {
        if (active) setInspecting(false);
      });

    return () => {
      active = false;
    };
  }, [open, files, remainingStorageBytes]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const totalOriginalBytes = items.reduce((sum, item) => sum + item.sizeBytes, 0);
  const hasUnsupportedFile = items.some((item) => item.mimeType === null);
  const anyOverPerFileCap = items.some(
    (item) => item.sizeBytes > MAX_VIDEO_FILE_SIZE_BYTES,
  );
  const exceedsRemainingQuota = totalOriginalBytes > remainingStorageBytes;
  const canUploadOriginalsDirectly =
    items.length > 0 &&
    !hasUnsupportedFile &&
    !anyOverPerFileCap &&
    !exceedsRemainingQuota;

  const originalDisabledReason = hasUnsupportedFile
    ? "Only MP4, MOV, and WebM videos are supported."
    : anyOverPerFileCap
      ? `Original exceeds the ${formatBytes(MAX_VIDEO_FILE_SIZE_BYTES)} per-video limit. Use Compress & Upload.`
      : exceedsRemainingQuota
        ? `Original (${formatBytes(totalOriginalBytes)}) exceeds your remaining storage (${formatBytes(remainingStorageBytes)}).`
        : "";

  function patchItemState(index: number, next: ItemRunState) {
    setItemStates((prev) => ({ ...prev, [index]: next }));
  }

  function handleCancel() {
    abortControllerRef.current?.abort();
    abortControllerRef.current = null;
    setRunning(false);
    if (completedRef.current.length > 0) {
      void onUploaded(completedRef.current);
      completedRef.current = [];
    }
    onClose();
  }

  async function uploadSingleClip(
    item: LocalVideoMetadata,
    fileToUpload: File,
    meta: { width: number; height: number; durationSeconds: number },
    index: number,
    signal: AbortSignal,
    savingsNote?: string,
  ): Promise<VideoUploadCompletion> {
    const contentType =
      normalizeVideoMimeType(fileToUpload.type, fileToUpload.name) ??
      "video/mp4";

    patchItemState(index, {
      stage: "uploading",
      label: "Extracting poster frame...",
      percent: 5,
      savingsNote,
    });

    const poster = await extractVideoPosterBlob(
      fileToUpload,
      meta.durationSeconds,
    );
    if (signal.aborted) {
      throw new DOMException("Upload canceled.", "AbortError");
    }

    const presignRes = await fetch("/api/uploads/video/presign", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        targetChapterId,
        filename: item.name,
        contentType,
        fileSize: fileToUpload.size,
        posterContentType: poster.mimeType,
      }),
    });
    if (!presignRes.ok) {
      const payload = (await presignRes.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(payload?.error || "Unable to prepare video upload.");
    }
    const { videoUploadUrl, videoKey, posterUploadUrl, posterKey } =
      (await presignRes.json()) as {
        videoUploadUrl: string;
        videoKey: string;
        posterUploadUrl: string;
        posterKey: string;
      };

    patchItemState(index, {
      stage: "uploading",
      label: "Uploading poster...",
      percent: 10,
      savingsNote,
    });
    await putBlobWithProgress(posterUploadUrl, poster.blob, poster.mimeType, {
      signal,
    });

    patchItemState(index, {
      stage: "uploading",
      label: "Uploading video... 0%",
      percent: 12,
      savingsNote,
    });
    await putBlobWithProgress(videoUploadUrl, fileToUpload, contentType, {
      signal,
      onProgress: (pct) => {
        patchItemState(index, {
          stage: "uploading",
          label: `Uploading video... ${pct}%`,
          percent: Math.max(12, pct),
          savingsNote,
        });
      },
    });

    patchItemState(index, { stage: "finalizing", savingsNote });
    const finalizeRes = await fetch("/api/uploads/video/finalize", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        targetChapterId,
        videoKey,
        posterKey,
        videoMimeType: contentType,
        durationSeconds: meta.durationSeconds || null,
        width: meta.width || poster.width || null,
        height: meta.height || poster.height || null,
        originalFilename: item.name,
        fallbackTakenAt: new Date(item.lastModified).toISOString(),
      }),
    });
    if (!finalizeRes.ok) {
      const payload = (await finalizeRes.json().catch(() => null)) as {
        error?: string;
      } | null;
      throw new Error(payload?.error || "Unable to finalize video upload.");
    }
    const finalized = (await finalizeRes.json()) as {
      photo?: BuilderPhoto;
      takenAt?: string | null;
      fallbackTakenAt?: string | null;
    };
    if (!finalized.photo) {
      throw new Error("Server did not return the uploaded video.");
    }

    patchItemState(index, { stage: "done", savingsNote });
    return {
      photo: finalized.photo,
      takenAt: finalized.takenAt ?? finalized.photo.taken_at,
      fallbackTakenAt:
        finalized.fallbackTakenAt ?? new Date(item.lastModified).toISOString(),
      originalName: item.name,
    };
  }

  async function runQueue(
    mode: "compress" | "original",
    startIndex = 0,
    forceOriginalForStartIndex = false,
    overrideItems?: LocalVideoMetadata[],
  ) {
    const activeItems = overrideItems ?? items;
    if (running || activeItems.length === 0) return;
    setRunning(true);
    setGlobalError("");
    setFallbackIndex(null);
    setFallbackMessage("");
    setFallbackCanUploadOriginal(false);

    const controller = new AbortController();
    abortControllerRef.current = controller;
    let remainingQuota = remainingStorageBytes;
    for (const done of completedRef.current) {
      remainingQuota = Math.max(
        0,
        remainingQuota -
          Number(done.photo.video_size_bytes ?? 0) -
          Number(done.photo.file_size_bytes ?? 0),
      );
    }

    try {
      for (let idx = startIndex; idx < activeItems.length; idx += 1) {
        const item = activeItems[idx];
        if (controller.signal.aborted) break;

        if (!item.mimeType) {
          patchItemState(idx, {
            stage: "error",
            message: "Unsupported video format.",
          });
          continue;
        }

        const useOriginal =
          mode === "original" || (forceOriginalForStartIndex && idx === startIndex);

        if (useOriginal) {
          const completed = await uploadSingleClip(
            item,
            item.file,
            {
              width: item.width,
              height: item.height,
              durationSeconds: item.durationSeconds,
            },
            idx,
            controller.signal,
          );
          completedRef.current.push(completed);
          remainingQuota = Math.max(0, remainingQuota - item.sizeBytes);
          continue;
        }

        if (!webCodecsSupported) {
          const decision = decideVideoCompressionOutcome({
            originalSizeBytes: item.sizeBytes,
            webCodecsSupported: false,
            remainingQuotaBytes: remainingQuota,
          });
          patchItemState(idx, {
            stage: "fallback",
            message: decision.reason,
            canUploadOriginal: decision.canUploadOriginal,
          });
          setFallbackIndex(idx);
          setFallbackMessage(decision.reason);
          setFallbackCanUploadOriginal(decision.canUploadOriginal);
          setRunning(false);
          return;
        }

        patchItemState(idx, { stage: "compressing", percent: 0 });
        let compressedResult: Awaited<
          ReturnType<typeof compressVideoWithMediabunny>
        > | null = null;
        let compressionError: string | null = null;

        try {
          compressedResult = await compressVideoWithMediabunny(item.file, {
            preset,
            signal: controller.signal,
            onProgress: (percent) => {
              patchItemState(idx, { stage: "compressing", percent });
            },
          });
        } catch (err) {
          if (err instanceof DOMException && err.name === "AbortError") {
            throw err;
          }
          compressionError =
            err instanceof Error ? err.message : "Compression failed.";
        }

        const decision = decideVideoCompressionOutcome({
          originalSizeBytes: item.sizeBytes,
          compressedSizeBytes: compressedResult?.file.size ?? null,
          compressionError,
          webCodecsSupported: true,
          remainingQuotaBytes: remainingQuota,
        });

        if (decision.action === "use_compressed" && compressedResult) {
          const savingsNote = `${formatBytes(item.sizeBytes)} -> ${formatBytes(compressedResult.file.size)}, saved ${decision.savedPercent}%`;
          const completed = await uploadSingleClip(
            item,
            compressedResult.file,
            {
              width: compressedResult.width || item.width,
              height: compressedResult.height || item.height,
              durationSeconds:
                compressedResult.durationSeconds || item.durationSeconds,
            },
            idx,
            controller.signal,
            savingsNote,
          );
          completedRef.current.push(completed);
          remainingQuota = Math.max(
            0,
            remainingQuota - compressedResult.file.size,
          );
        } else if (decision.action === "auto_upload_original") {
          patchItemState(idx, {
            stage: "uploading",
            label: decision.reason,
            percent: 5,
            savingsNote: "Already compact",
          });
          const completed = await uploadSingleClip(
            item,
            item.file,
            {
              width: item.width,
              height: item.height,
              durationSeconds: item.durationSeconds,
            },
            idx,
            controller.signal,
            "Already compact · original uploaded",
          );
          completedRef.current.push(completed);
          remainingQuota = Math.max(0, remainingQuota - item.sizeBytes);
        } else {
          patchItemState(idx, {
            stage: "fallback",
            message: decision.reason,
            canUploadOriginal: decision.canUploadOriginal,
          });
          setFallbackIndex(idx);
          setFallbackMessage(decision.reason);
          setFallbackCanUploadOriginal(decision.canUploadOriginal);
          setRunning(false);
          return;
        }
      }

      if (completedRef.current.length > 0) {
        const finished = [...completedRef.current];
        completedRef.current = [];
        await onUploaded(finished);
      }
      setRunning(false);
      onClose();
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setRunning(false);
        return;
      }
      setGlobalError(
        err instanceof Error ? err.message : "Video upload failed.",
      );
      setRunning(false);
    } finally {
      abortControllerRef.current = null;
    }
  }

  useEffect(() => {
    runQueueRef.current = runQueue;
  });

  if (!open) return null;

  const modalTitle =
    fallbackIndex !== null
      ? fallbackCanUploadOriginal
        ? "Upload original video?"
        : "Video could not be uploaded"
      : running
        ? items.length > 1
          ? `Uploading ${items.length} videos`
          : "Uploading video"
        : items.length > 1
          ? `Prepare ${items.length} videos`
          : "Compress video before uploading?";

  return (
    <div
      className="video-upload-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="video-upload-modal-title"
    >
      <div className="video-upload-modal">
        <header className="video-upload-modal-header">
          <div>
            <p className="video-upload-modal-kicker">Chapter video</p>
            <h2 id="video-upload-modal-title">{modalTitle}</h2>
            <p className="video-upload-modal-sub">
              Target: {targetTitle || "Chapter"} · Remaining storage:{" "}
              {formatBytes(remainingStorageBytes)}
            </p>
          </div>
          <button
            type="button"
            className="video-upload-modal-close"
            onClick={handleCancel}
            aria-label="Close video upload dialog"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" />
            </svg>
          </button>
        </header>

        <div className="video-upload-modal-body">
          {inspecting ? (
            <p className="video-upload-modal-note">Reading video details...</p>
          ) : (
            <ul className="video-upload-file-list">
              {items.map((item, idx) => {
                const state = itemStates[idx] ?? { stage: "ready" };
                return (
                  <li key={`${item.name}-${idx}`} className="video-upload-file-row">
                    <div className="video-upload-file-head">
                      <strong className="video-upload-file-name">
                        {item.name}
                      </strong>
                      <span className="video-upload-file-meta">
                        {formatBytes(item.sizeBytes)}
                        {item.width > 0 && item.height > 0
                          ? ` · ${item.width}x${item.height}`
                          : ""}
                        {item.durationSeconds > 0
                          ? ` · ${formatVideoDuration(item.durationSeconds)}`
                          : ""}
                      </span>
                    </div>

                    {state.stage === "compressing" && (
                      <div className="video-upload-progress-block">
                        <span>Compressing video... {state.percent}%</span>
                        <div className="video-upload-progress-track">
                          <span style={{ width: `${state.percent}%` }} />
                        </div>
                      </div>
                    )}

                    {state.stage === "uploading" && (
                      <div className="video-upload-progress-block">
                        <span>
                          {state.savingsNote
                            ? `${state.savingsNote} · ${state.label}`
                            : state.label}
                        </span>
                        <div className="video-upload-progress-track">
                          <span style={{ width: `${state.percent}%` }} />
                        </div>
                      </div>
                    )}

                    {state.stage === "finalizing" && (
                      <div className="video-upload-progress-block">
                        <span>
                          {state.savingsNote
                            ? `${state.savingsNote} · Finalizing...`
                            : "Finalizing..."}
                        </span>
                        <div className="video-upload-progress-track">
                          <span style={{ width: "100%" }} />
                        </div>
                      </div>
                    )}

                    {state.stage === "done" && (
                      <p className="video-upload-status-ok">
                        {state.savingsNote
                          ? `Uploaded (${state.savingsNote})`
                          : "Uploaded"}
                      </p>
                    )}

                    {state.stage === "error" && (
                      <p className="video-upload-status-err" role="alert">
                        {state.message}
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {!running && fallbackIndex === null && !inspecting && (
            <div className="video-upload-quality-block">
              <span className="video-upload-quality-label">
                Compression quality
              </span>
              <div
                className="video-upload-quality-toggle"
                role="radiogroup"
                aria-label="Compression quality"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={preset === "1080p"}
                  className={preset === "1080p" ? "is-active" : undefined}
                  onClick={() => setPreset("1080p")}
                >
                  1080p (Recommended)
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={preset === "720p"}
                  className={preset === "720p" ? "is-active" : undefined}
                  onClick={() => setPreset("720p")}
                >
                  720p (Smallest)
                </button>
              </div>
              <p className="video-upload-modal-note">
                H.264 MP4 with fast-start playback, compressed right on your
                device. Originals use more storage and keep device metadata.
              </p>
              {originalDisabledReason && (
                <p className="video-upload-modal-warn">{originalDisabledReason}</p>
              )}
              {!webCodecsSupported && (
                <p className="video-upload-modal-warn">
                  In-browser compression is unavailable on this browser. You can
                  upload the original clip directly if it fits within limits.
                </p>
              )}
            </div>
          )}

          {fallbackIndex !== null && (
            <div className="video-upload-fallback-box" role="status">
              <p>{fallbackMessage}</p>
            </div>
          )}

          {globalError && (
            <p className="video-upload-status-err" role="alert">
              {globalError}
            </p>
          )}
        </div>

        <footer className="video-upload-modal-footer">
          {running ? (
            <button
              type="button"
              className="video-upload-btn-secondary"
              onClick={handleCancel}
            >
              Cancel
            </button>
          ) : fallbackIndex !== null ? (
            <>
              <button
                type="button"
                className="video-upload-btn-secondary"
                onClick={handleCancel}
              >
                Cancel
              </button>
              {fallbackCanUploadOriginal && (
                <button
                  type="button"
                  className="video-upload-btn-primary"
                  onClick={() => void runQueue("compress", fallbackIndex, true)}
                >
                  Upload Original
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                className="video-upload-btn-secondary"
                disabled={inspecting || !canUploadOriginalsDirectly}
                title={originalDisabledReason || undefined}
                onClick={() => void runQueue("original")}
              >
                Upload Original
              </button>
              <button
                type="button"
                className="video-upload-btn-primary"
                disabled={
                  inspecting ||
                  items.length === 0 ||
                  hasUnsupportedFile ||
                  !webCodecsSupported
                }
                onClick={() => void runQueue("compress")}
              >
                Compress &amp; Upload (Recommended)
              </button>
            </>
          )}
        </footer>
      </div>
    </div>
  );
}
