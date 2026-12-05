"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { deletePhoto, movePhoto, updatePhotoCaption } from "@/app/actions/photos";
import type { Database } from "@/types/database";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type PhotoRow = Database["public"]["Tables"]["photos"]["Row"];

export type BuilderPhoto = PhotoRow & { thumbUrl: string };

type UploadStatus = {
  id: string;
  name: string;
  progress: number;
  stage: "uploading" | "processing" | "complete" | "error";
  message?: string;
};

export default function ChapterBuilder({
  chapter,
  photos,
}: {
  chapter: ChapterRow;
  photos: BuilderPhoto[];
}) {
  const router = useRouter();
  const [dragging, setDragging] = useState(false);
  const [uploads, setUploads] = useState<UploadStatus[]>([]);
  const [actionError, setActionError] = useState("");
  const [busyPhotoId, setBusyPhotoId] = useState<string | null>(null);

  async function addFiles(files: File[]) {
    const imageFiles = files.filter((file) => file.size > 0);
    if (imageFiles.length === 0) return;

    const initialUploads = imageFiles.map<UploadStatus>((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      progress: 0,
      stage: "uploading",
    }));
    setUploads((current) => [...current, ...initialUploads]);

    await Promise.all(
      imageFiles.map(async (file, index) => {
        const uploadId = initialUploads[index].id;
        try {
          const presignResponse = await fetch("/api/uploads/presign", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              chapterId: chapter.id,
              filename: file.name,
              contentType: file.type,
              fileSize: file.size,
            }),
          });
          if (!presignResponse.ok) throw new Error(await responseError(presignResponse));
          const { uploadUrl, originalKey } = (await presignResponse.json()) as {
            uploadUrl: string;
            originalKey: string;
          };

          await putWithProgress(uploadUrl, file, (progress) => {
            updateUpload(uploadId, { progress });
          });
          updateUpload(uploadId, { progress: 100, stage: "processing" });

          const processResponse = await fetch("/api/uploads/process", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ chapterId: chapter.id, originalKey }),
          });
          if (!processResponse.ok) throw new Error(await responseError(processResponse));

          updateUpload(uploadId, { stage: "complete" });
        } catch (error) {
          updateUpload(uploadId, {
            stage: "error",
            message: error instanceof Error ? error.message : "Upload failed.",
          });
        }
      }),
    );
    router.refresh();
  }

  function updateUpload(id: string, patch: Partial<UploadStatus>) {
    setUploads((current) =>
      current.map((upload) => (upload.id === id ? { ...upload, ...patch } : upload)),
    );
  }

  async function saveCaption(photoId: string, caption: string) {
    setBusyPhotoId(photoId);
    setActionError("");
    const result = await updatePhotoCaption(photoId, chapter.id, caption);
    if (result.error) setActionError(result.error);
    else router.refresh();
    setBusyPhotoId(null);
  }

  async function changeOrder(photoId: string, direction: "up" | "down") {
    setBusyPhotoId(photoId);
    setActionError("");
    const result = await movePhoto(photoId, chapter.id, direction);
    if (result.error) setActionError(result.error);
    else router.refresh();
    setBusyPhotoId(null);
  }

  async function removePhoto(photoId: string) {
    if (!window.confirm("Delete this photo and all of its stored versions?")) return;
    setBusyPhotoId(photoId);
    setActionError("");
    const result = await deletePhoto(photoId, chapter.id);
    if (result.error) setActionError(result.error);
    else router.refresh();
    setBusyPhotoId(null);
  }

  return (
    <main className="builder-shell">
      <header className="builder-header">
        <Link className="auth-brand" href="/dashboard" aria-label="Back to dashboard">
          <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
            <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
            <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
          </svg>
          <span>hiplah</span>
        </Link>
        <Link className="builder-view-link" href={`/c/${chapter.share_token}`}>
          View Chapter
        </Link>
      </header>

      <section className="builder-title">
        <p className="chapter-kicker">Chapter builder</p>
        <h1>{chapter.title}</h1>
        {chapter.subtitle && <p>{chapter.subtitle}</p>}
      </section>

      <section
        className={`upload-dropzone ${dragging ? "upload-dropzone-active" : ""}`}
        onDragEnter={(event) => {
          event.preventDefault();
          setDragging(true);
        }}
        onDragOver={(event) => event.preventDefault()}
        onDragLeave={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
            setDragging(false);
          }
        }}
        onDrop={(event) => {
          event.preventDefault();
          setDragging(false);
          void addFiles(Array.from(event.dataTransfer.files));
        }}
      >
        <input
          id="photo-upload"
          type="file"
          accept="image/jpeg,image/png,image/webp"
          multiple
          onChange={(event) => {
            void addFiles(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = "";
          }}
        />
        <label htmlFor="photo-upload">
          <span>Drop your photographs here</span>
          <small>JPEG, PNG, or WebP · up to 25 MB each</small>
          <b>Choose Photos</b>
        </label>
      </section>

      {uploads.length > 0 && (
        <section className="upload-queue" aria-label="Upload progress" aria-live="polite">
          {uploads.map((upload) => (
            <div className="upload-queue-item" key={upload.id}>
              <div>
                <strong>{upload.name}</strong>
                <span>
                  {upload.stage === "uploading" && `Uploading ${upload.progress}%`}
                  {upload.stage === "processing" && "Creating WebP editions..."}
                  {upload.stage === "complete" && "Ready"}
                  {upload.stage === "error" && upload.message}
                </span>
              </div>
              <div className={`upload-progress upload-progress-${upload.stage}`}>
                <span style={{ width: `${upload.stage === "complete" ? 100 : upload.progress}%` }} />
              </div>
            </div>
          ))}
        </section>
      )}

      {actionError && <p className="builder-error" role="alert">{actionError}</p>}

      <section className="builder-photo-grid" aria-label="Chapter photos">
        {photos.length === 0 ? (
          <div className="builder-empty">
            <p>No photos in this chapter yet.</p>
            <span>Add a few photographs to begin arranging the story.</span>
          </div>
        ) : (
          photos.map((photo, index) => (
            <PhotoManagerCard
              key={photo.id}
              photo={photo}
              index={index}
              total={photos.length}
              busy={busyPhotoId === photo.id}
              onSaveCaption={(caption) => saveCaption(photo.id, caption)}
              onMove={(direction) => changeOrder(photo.id, direction)}
              onDelete={() => removePhoto(photo.id)}
            />
          ))
        )}
      </section>
    </main>
  );
}

function PhotoManagerCard({
  photo,
  index,
  total,
  busy,
  onSaveCaption,
  onMove,
  onDelete,
}: {
  photo: BuilderPhoto;
  index: number;
  total: number;
  busy: boolean;
  onSaveCaption: (caption: string) => Promise<void>;
  onMove: (direction: "up" | "down") => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [caption, setCaption] = useState(photo.caption ?? "");

  return (
    <article className="builder-photo-card">
      <div className="builder-photo">
        <Image
          src={photo.thumbUrl}
          alt={photo.alt || `Chapter photo ${index + 1}`}
          fill
          sizes="(min-width: 1200px) 28vw, (min-width: 720px) 44vw, 100vw"
          unoptimized
        />
        <span>{String(index + 1).padStart(2, "0")}</span>
      </div>
      <div className="builder-photo-controls">
        <label htmlFor={`caption-${photo.id}`}>Caption</label>
        <textarea
          id={`caption-${photo.id}`}
          value={caption}
          onChange={(event) => setCaption(event.target.value)}
          maxLength={500}
          placeholder="Add a quiet line about this photograph"
        />
        <div className="builder-photo-actions">
          <button type="button" disabled={busy} onClick={() => onSaveCaption(caption)}>
            Save caption
          </button>
          <div>
            <button
              type="button"
              disabled={busy || index === 0}
              onClick={() => onMove("up")}
              aria-label="Move photo up"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={busy || index === total - 1}
              onClick={() => onMove("down")}
              aria-label="Move photo down"
            >
              ↓
            </button>
            <button type="button" disabled={busy} onClick={() => onDelete()} className="delete-photo">
              Delete
            </button>
          </div>
        </div>
      </div>
    </article>
  );
}

function putWithProgress(
  uploadUrl: string,
  file: File,
  onProgress: (progress: number) => void,
) {
  return new Promise<void>((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open("PUT", uploadUrl);
    request.setRequestHeader("Content-Type", file.type);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      if (request.status >= 200 && request.status < 300) resolve();
      else reject(new Error(`R2 rejected the upload (${request.status}).`));
    };
    request.onerror = () => reject(new Error("The upload connection failed."));
    request.send(file);
  });
}

async function responseError(response: Response) {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error ?? `Request failed (${response.status}).`;
}
