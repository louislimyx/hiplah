"use client";

import { useId, useState } from "react";
import { MAX_PHOTOS_PER_CHAPTER } from "@/lib/quotas";
import { CHAPTER_MEDIA_ACCEPT_ATTRIBUTE } from "@/lib/videoUploadRules";

export type UploadStatus = {
  id: string;
  name: string;
  progress: number;
  stage: "queued" | "converting" | "uploading" | "processing" | "complete" | "error";
  message?: string;
};

export default function PhotoDropzone({
  targetChapterId,
  targetTitle,
  photoCount,
  uploads,
  onFiles,
  compact = false,
}: {
  targetChapterId: string;
  targetTitle: string;
  photoCount: number;
  uploads: UploadStatus[];
  onFiles: (files: File[], targetChapterId: string) => void;
  compact?: boolean;
}) {
  const [dragging, setDragging] = useState(false);
  const inputId = useId();
  const full = photoCount >= MAX_PHOTOS_PER_CHAPTER;

  return (
    <div className={compact ? "photo-dropzone-compact" : undefined}>
      <section
        className={`upload-dropzone ${dragging ? "upload-dropzone-active" : ""}`}
        onDragEnter={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setDragging(true);
        }}
        onDragOver={(event) => {
          event.preventDefault();
          event.stopPropagation();
          event.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(event) => {
          event.preventDefault();
          event.stopPropagation();
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          event.stopPropagation();
          setDragging(false);
          onFiles(Array.from(event.dataTransfer.files), targetChapterId);
        }}
      >
        <input
          id={inputId}
          type="file"
          accept={CHAPTER_MEDIA_ACCEPT_ATTRIBUTE}
          disabled={full}
          multiple
          onChange={(event) => {
            onFiles(Array.from(event.currentTarget.files ?? []), targetChapterId);
            event.currentTarget.value = "";
          }}
        />
        <label htmlFor={inputId}>
          <span>Drop photos or videos into {targetTitle || "your chapter"}</span>
          <small>
            {photoCount} / {MAX_PHOTOS_PER_CHAPTER} items · JPEG, PNG, WebP, HEIC, MP4, MOV, or WebM
          </small>
          <b>{full ? "This chapter is full" : "CHOOSE MEDIA"}</b>
        </label>
      </section>
      <UploadQueue uploads={uploads} />
    </div>
  );
}

function UploadQueue({ uploads }: { uploads: UploadStatus[] }) {
  if (uploads.length === 0) return null;
  return (
    <section className="upload-queue" aria-label="Upload progress" aria-live="polite">
      {uploads.map((upload) => (
        <div className="upload-queue-item" key={upload.id}>
          <div>
            <strong>{upload.name}</strong>
            <span>
              {upload.stage === "queued" && "Waiting to upload..."}
              {upload.stage === "converting" && "Converting HEIC..."}
              {upload.stage === "uploading" && `Uploading ${upload.progress}%`}
              {upload.stage === "processing" && "Processing..."}
              {(upload.stage === "complete" || upload.stage === "error") && upload.message}
            </span>
          </div>
          <div className={`upload-progress upload-progress-${upload.stage}`}>
            <span
              style={{
                width: `${upload.stage === "complete" ? 100 : upload.progress}%`,
              }}
            />
          </div>
        </div>
      ))}
    </section>
  );
}
