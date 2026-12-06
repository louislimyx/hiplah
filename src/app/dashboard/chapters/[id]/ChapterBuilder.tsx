"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { convertHeicToJpeg, isHeicFile } from "@/lib/heic-client";
import { resolveChapterCover } from "@/lib/data/chapters";
import { MAX_PHOTOS_PER_CHAPTER } from "@/lib/quotas";
import { CHAPTER_CATEGORIES, COUNTRIES } from "@/lib/taxonomy";
import type { Database } from "@/types/database";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type PhotoRow = Database["public"]["Tables"]["photos"]["Row"];

export type BuilderPhoto = PhotoRow & { thumbUrl: string };
export type BuilderSubchapter = ChapterRow & {
  photoCount: number;
  coverUrl: string | null;
};

type UploadStatus = {
  id: string;
  name: string;
  progress: number;
  stage: "queued" | "converting" | "uploading" | "processing" | "complete" | "error";
  message?: string;
};

type ChapterDetails = {
  title: string;
  subtitle: string;
  eventDate: string;
  visibility: "link_only" | "private";
  country: string;
  city: string;
  category: string;
};

export default function ChapterBuilder({
  chapter,
  photos,
  parent,
  subchapters: initialSubchapters,
}: {
  chapter: ChapterRow;
  photos: BuilderPhoto[];
  parent: Pick<ChapterRow, "id" | "title"> | null;
  subchapters: BuilderSubchapter[];
}) {
  const router = useRouter();
  const initialDetails: ChapterDetails = {
    title: chapter.title,
    subtitle: chapter.subtitle ?? "",
    eventDate: chapter.event_date ?? "",
    visibility: chapter.visibility,
    country: chapter.country ?? "",
    city: chapter.city ?? "",
    category: chapter.category ?? "",
  };
  const [details, setDetails] = useState(initialDetails);
  const [savedDetails, setSavedDetails] = useState(initialDetails);
  const [detailsStatus, setDetailsStatus] = useState<
    "idle" | "saving" | "saved"
  >("idle");
  const [detailsError, setDetailsError] = useState("");
  const [dragging, setDragging] = useState(false);
  const [draggedPhotoId, setDraggedPhotoId] = useState<string | null>(null);
  const [orderedPhotos, setOrderedPhotos] = useState(photos);
  const [coverPhotoId, setCoverPhotoId] = useState<string | null>(
    resolveChapterCover(photos)?.id ?? null,
  );
  const [uploads, setUploads] = useState<UploadStatus[]>([]);
  const [actionError, setActionError] = useState("");
  const [reordering, setReordering] = useState(false);
  const [confirmingChapterDelete, setConfirmingChapterDelete] = useState(false);
  const [deletingChapter, setDeletingChapter] = useState(false);
  const [subchapters, setSubchapters] = useState(initialSubchapters);
  const [subchapterPending, setSubchapterPending] = useState(false);
  const [subchapterError, setSubchapterError] = useState("");
  const detailsDirty = !chapterDetailsEqual(details, savedDetails);
  const chapterFull = orderedPhotos.length >= MAX_PHOTOS_PER_CHAPTER;

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setOrderedPhotos((current) => {
        const localPhotos = new Map(current.map((photo) => [photo.id, photo]));
        const synced = photos.map((photo) => {
          const existing = localPhotos.get(photo.id);
          return existing ? { ...photo, caption: existing.caption } : photo;
        });
        const newLocalPhotos = current.filter(
          (photo) => !synced.some((item) => item.id === photo.id),
        );
        return [...synced, ...newLocalPhotos].sort(
          (left, right) =>
            left.sort_order - right.sort_order ||
            left.created_at.localeCompare(right.created_at),
        );
      });
    });
    return () => {
      cancelled = true;
    };
  }, [photos]);

  async function saveChapterDetails(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!detailsDirty || detailsStatus === "saving") return;
    setDetailsStatus("saving");
    setDetailsError("");

    try {
      const response = await fetch(`/api/dashboard/chapters/${chapter.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(details),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        chapter?: ChapterRow;
      };
      if (!response.ok || !payload.chapter) {
        throw new Error(payload.error ?? "Unable to save chapter details.");
      }

      const updated: ChapterDetails = {
        title: payload.chapter.title,
        subtitle: payload.chapter.subtitle ?? "",
        eventDate: payload.chapter.event_date ?? "",
        visibility: payload.chapter.visibility,
        country: payload.chapter.country ?? "",
        city: payload.chapter.city ?? "",
        category: payload.chapter.category ?? "",
      };
      setDetails(updated);
      setSavedDetails(updated);
      setDetailsStatus("saved");
      router.refresh();
    } catch (error) {
      setDetailsStatus("idle");
      setDetailsError(
        error instanceof Error ? error.message : "Unable to save chapter details.",
      );
    }
  }

  async function addFiles(files: File[]) {
    if (chapterFull) {
      setActionError(
        `This chapter has reached its ${MAX_PHOTOS_PER_CHAPTER}-photo limit.`,
      );
      return;
    }
    const imageFiles = files.filter((file) => file.size > 0);
    if (imageFiles.length === 0) return;

    const initialUploads = imageFiles.map<UploadStatus>((file) => ({
      id: crypto.randomUUID(),
      name: file.name,
      progress: 0,
      stage: "queued",
    }));
    setUploads((current) => [...current, ...initialUploads]);

    const preparedFiles: { file: File; uploadId: string }[] = [];
    const totalHeicFiles = imageFiles.filter(isHeicFile).length;
    let convertedHeic = 0;

    for (const [index, file] of imageFiles.entries()) {
      const uploadId = initialUploads[index].id;
      let preparedFile = file;
      if (isHeicFile(file)) {
        convertedHeic += 1;
        updateUpload(uploadId, {
          stage: "converting",
          message: `Converting HEIC (${convertedHeic}/${totalHeicFiles})...`,
        });
        try {
          preparedFile = await convertHeicToJpeg(file);
          updateUpload(uploadId, {
            name: preparedFile.name,
            stage: "queued",
            message: undefined,
          });
        } catch (error) {
          updateUpload(uploadId, {
            stage: "error",
            message:
              error instanceof Error ? error.message : "Could not convert HEIC file.",
          });
          continue;
        }
      }
      preparedFiles.push({ file: preparedFile, uploadId });
    }

    await Promise.all(
      preparedFiles.map(async ({ file, uploadId }) => {
        updateUpload(uploadId, { stage: "uploading", message: undefined });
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
          if (!presignResponse.ok) {
            throw new Error(await responseError(presignResponse));
          }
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
          if (!processResponse.ok) {
            throw new Error(await responseError(processResponse));
          }
          const payload = (await processResponse.json()) as { photo?: BuilderPhoto };
          if (payload.photo) {
            const createdPhoto = payload.photo;
            setOrderedPhotos((current) =>
              current.some((photo) => photo.id === createdPhoto.id)
                ? current
                : [...current, createdPhoto].sort(
                    (left, right) => left.sort_order - right.sort_order,
                  ),
            );
          }
          updateUpload(uploadId, {
            stage: "complete",
            message: "Added to chapter",
          });
          window.setTimeout(() => {
            setUploads((current) =>
              current.filter((upload) => upload.id !== uploadId),
            );
          }, 2200);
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

  async function persistOrder(nextPhotos: BuilderPhoto[]) {
    if (reordering) return;
    const previous = orderedPhotos;
    setOrderedPhotos(nextPhotos);
    setReordering(true);
    setActionError("");

    try {
      const response = await fetch(
        `/api/dashboard/chapters/${chapter.id}/photos/reorder`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderedPhotoIds: nextPhotos.map((photo) => photo.id),
          }),
        },
      );
      if (!response.ok) throw new Error(await responseError(response));
    } catch (error) {
      setOrderedPhotos(previous);
      setActionError(
        error instanceof Error ? error.message : "Unable to reorder photos.",
      );
    } finally {
      setReordering(false);
    }
  }

  function movePhoto(photoId: string, direction: "up" | "down") {
    const currentIndex = orderedPhotos.findIndex((photo) => photo.id === photoId);
    const targetIndex = currentIndex + (direction === "up" ? -1 : 1);
    if (
      currentIndex < 0 ||
      targetIndex < 0 ||
      targetIndex >= orderedPhotos.length
    ) {
      return;
    }
    const next = [...orderedPhotos];
    [next[currentIndex], next[targetIndex]] = [next[targetIndex], next[currentIndex]];
    void persistOrder(next);
  }

  function dropPhoto(targetPhotoId: string) {
    if (!draggedPhotoId || draggedPhotoId === targetPhotoId) return;
    const fromIndex = orderedPhotos.findIndex(
      (photo) => photo.id === draggedPhotoId,
    );
    const toIndex = orderedPhotos.findIndex(
      (photo) => photo.id === targetPhotoId,
    );
    if (fromIndex < 0 || toIndex < 0) return;
    const next = [...orderedPhotos];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setDraggedPhotoId(null);
    void persistOrder(next);
  }

  async function saveCaption(photoId: string, caption: string) {
    const response = await fetch(
      `/api/dashboard/chapters/${chapter.id}/photos/${photoId}`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ caption: caption.trim() || null }),
      },
    );
    if (!response.ok) throw new Error(await responseError(response));
    setOrderedPhotos((current) =>
      current.map((photo) =>
        photo.id === photoId ? { ...photo, caption: caption.trim() || null } : photo,
      ),
    );
  }

  async function setCover(photoId: string) {
    setActionError("");
    const previous = coverPhotoId;
    setCoverPhotoId(photoId);
    try {
      const response = await fetch(`/api/dashboard/chapters/${chapter.id}/cover`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ photoId }),
      });
      if (!response.ok) throw new Error(await responseError(response));
    } catch (error) {
      setCoverPhotoId(previous);
      setActionError(
        error instanceof Error ? error.message : "Unable to update cover.",
      );
    }
  }

  async function removePhoto(photoId: string) {
    setActionError("");
    const response = await fetch(
      `/api/dashboard/chapters/${chapter.id}/photos/${photoId}`,
      { method: "DELETE" },
    );
    if (!response.ok) throw new Error(await responseError(response));
    const remainingPhotos = orderedPhotos.filter((photo) => photo.id !== photoId);
    setOrderedPhotos(remainingPhotos);
    if (coverPhotoId === photoId) {
      setCoverPhotoId(remainingPhotos[0]?.id ?? null);
    }
  }

  async function deleteChapter() {
    if (deletingChapter) return;
    setDeletingChapter(true);
    setActionError("");
    try {
      const response = await fetch(`/api/dashboard/chapters/${chapter.id}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error(await responseError(response));
      router.push("/dashboard");
      router.refresh();
    } catch (error) {
      setActionError(
        error instanceof Error ? error.message : "Unable to delete chapter.",
      );
      setDeletingChapter(false);
    }
  }

  async function addSubchapter(event: FormEvent<HTMLFormElement>) {
      event.preventDefault();
      if (subchapterPending) return;
      const form = event.currentTarget;
      const formData = new FormData(form);
      setSubchapterPending(true);
      setSubchapterError("");
      try {
        const response = await fetch("/api/dashboard/chapters", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            parentChapterId: chapter.id,
            title: formData.get("title"),
            city: formData.get("city"),
            category: formData.get("category"),
            eventDate: formData.get("eventDate") || null,
          }),
        });
        const payload = (await response.json()) as {
          error?: string;
          chapter?: ChapterRow;
        };
        if (!response.ok || !payload.chapter) {
          throw new Error(payload.error ?? "Unable to add subchapter.");
        }
        const createdChapter = payload.chapter;
        setSubchapters((current) => [
          ...current,
          { ...createdChapter, photoCount: 0, coverUrl: null },
        ]);
        form.reset();
      } catch (error) {
        setSubchapterError(
          error instanceof Error ? error.message : "Unable to add subchapter.",
        );
      } finally {
        setSubchapterPending(false);
      }
    }

  async function moveSubchapter(subchapterId: string, direction: "up" | "down") {
      const index = subchapters.findIndex((item) => item.id === subchapterId);
      const target = index + (direction === "up" ? -1 : 1);
      if (index < 0 || target < 0 || target >= subchapters.length) return;
      const previous = subchapters;
      const next = [...subchapters];
      [next[index], next[target]] = [next[target], next[index]];
      setSubchapters(next);
      try {
        const response = await fetch(
          `/api/dashboard/chapters/${chapter.id}/subchapters/reorder`,
          {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              orderedSubchapterIds: next.map((item) => item.id),
            }),
          },
        );
        if (!response.ok) throw new Error(await responseError(response));
      } catch (error) {
        setSubchapters(previous);
        setSubchapterError(
          error instanceof Error ? error.message : "Unable to reorder subchapters.",
        );
    }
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
        {parent && (
          <Link className="builder-parent-link" href={`/dashboard/chapters/${parent.id}`}>
            ← Back to {parent.title}
          </Link>
        )}
        <p className="chapter-kicker">Chapter builder</p>
        <h1>{savedDetails.title}</h1>
        {savedDetails.subtitle && <p>{savedDetails.subtitle}</p>}
      </section>

      <section className="chapter-details-editor" aria-labelledby="chapter-details-title">
        <div className="chapter-details-heading">
          <div>
            <p className="chapter-kicker">Chapter settings</p>
            <h2 id="chapter-details-title">Chapter Details</h2>
          </div>
          <span aria-live="polite">
            {detailsStatus === "saving" && "Saving..."}
            {detailsStatus === "saved" && !detailsDirty && "Saved"}
          </span>
        </div>
        <form onSubmit={saveChapterDetails}>
          <div className="form-field chapter-details-title">
            <label htmlFor="chapter-title">Title</label>
            <input
              id="chapter-title"
              value={details.title}
              onChange={(event) => {
                setDetails((current) => ({
                  ...current,
                  title: event.target.value,
                }));
                setDetailsStatus("idle");
              }}
              maxLength={120}
              required
            />
          </div>
          <div className="form-field chapter-details-subtitle">
            <label htmlFor="chapter-subtitle">Subtitle</label>
            <input
              id="chapter-subtitle"
              value={details.subtitle}
              onChange={(event) => {
                setDetails((current) => ({
                  ...current,
                  subtitle: event.target.value,
                }));
                setDetailsStatus("idle");
              }}
              maxLength={300}
              placeholder="A few words about the chapter"
            />
          </div>
          {!chapter.parent_chapter_id ? (
            <div className="form-field">
              <label htmlFor="chapter-country">Country</label>
              <select
                id="chapter-country"
                value={details.country}
                onChange={(event) => {
                  setDetails((current) => ({
                    ...current,
                    country: event.target.value,
                  }));
                  setDetailsStatus("idle");
                }}
              >
                <option value="">Not set</option>
                {COUNTRIES.map((country) => (
                  <option value={country.name} key={country.name}>{country.name}</option>
                ))}
              </select>
            </div>
          ) : (
            <div className="form-field">
              <label htmlFor="chapter-city">City</label>
              <input
                id="chapter-city"
                value={details.city}
                onChange={(event) => {
                  setDetails((current) => ({ ...current, city: event.target.value }));
                  setDetailsStatus("idle");
                }}
                maxLength={100}
              />
            </div>
          )}
          <div className="form-field">
            <label htmlFor="chapter-category">Category</label>
            <select
              id="chapter-category"
              value={details.category}
              onChange={(event) => {
                setDetails((current) => ({
                  ...current,
                  category: event.target.value,
                }));
                setDetailsStatus("idle");
              }}
            >
              <option value="">Not set</option>
              {CHAPTER_CATEGORIES.map((category) => (
                <option value={category} key={category}>{category}</option>
              ))}
            </select>
          </div>
          <div className="form-field">
            <label htmlFor="chapter-event-date">Event date</label>
            <input
              id="chapter-event-date"
              type="date"
              value={details.eventDate}
              onChange={(event) => {
                setDetails((current) => ({
                  ...current,
                  eventDate: event.target.value,
                }));
                setDetailsStatus("idle");
              }}
            />
          </div>
          <div className="form-field">
            <label htmlFor="chapter-visibility">Visibility</label>
            <select
              id="chapter-visibility"
              value={details.visibility}
              onChange={(event) => {
                setDetails((current) => ({
                  ...current,
                  visibility: event.target.value as ChapterDetails["visibility"],
                }));
                setDetailsStatus("idle");
              }}
            >
              <option value="link_only">Shareable</option>
              <option value="private">Private</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={!detailsDirty || detailsStatus === "saving"}
          >
            {detailsStatus === "saving" ? "Saving..." : "Save Changes"}
          </button>
        </form>
        {detailsError && <p className="chapter-details-error" role="alert">{detailsError}</p>}
      </section>

      {!chapter.parent_chapter_id && (
        <section className="builder-subchapters" aria-labelledby="subchapters-title">
          <div className="builder-subchapters-heading">
            <div>
              <p className="chapter-kicker">Chapter structure</p>
              <h2 id="subchapters-title">Subchapters</h2>
            </div>
            <span>{subchapters.length}</span>
          </div>
          <form onSubmit={addSubchapter} className="subchapter-form">
            <label>
              Title
              <input name="title" maxLength={120} required placeholder="Day 1 · Arrival" />
            </label>
            <label>
              City
              <input name="city" maxLength={100} placeholder="City" />
            </label>
            <label>
              Category
              <select name="category" defaultValue="">
                <option value="">Not set</option>
                {CHAPTER_CATEGORIES.map((category) => (
                  <option key={category} value={category}>{category}</option>
                ))}
              </select>
            </label>
            <label>
              Event date
              <input name="eventDate" type="date" />
            </label>
            <button type="submit" disabled={subchapterPending}>
              {subchapterPending ? "Adding..." : "+ Add Subchapter"}
            </button>
          </form>
          {subchapterError && <p className="builder-error" role="alert">{subchapterError}</p>}
          <div className="subchapter-list">
            {subchapters.map((subchapter, index) => (
              <article className="subchapter-card" key={subchapter.id}>
                <div className="subchapter-cover">
                  {subchapter.coverUrl && (
                    <Image src={subchapter.coverUrl} alt="" fill unoptimized />
                  )}
                </div>
                <div className="subchapter-copy">
                  <h3>{subchapter.title}</h3>
                  <div className="subchapter-meta">
                    {subchapter.city && <span>{subchapter.city}</span>}
                    {subchapter.category && <span>{subchapter.category}</span>}
                    <span>{subchapter.photoCount} {subchapter.photoCount === 1 ? "photo" : "photos"}</span>
                  </div>
                  <Link href={`/dashboard/chapters/${subchapter.id}`}>
                    Open / Add Photos →
                  </Link>
                </div>
                <div className="subchapter-order">
                  <button
                    type="button"
                    disabled={index === 0}
                    onClick={() => moveSubchapter(subchapter.id, "up")}
                    aria-label={`Move ${subchapter.title} up`}
                  >↑</button>
                  <button
                    type="button"
                    disabled={index === subchapters.length - 1}
                    onClick={() => moveSubchapter(subchapter.id, "down")}
                    aria-label={`Move ${subchapter.title} down`}
                  >↓</button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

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
          accept="image/jpeg,image/png,image/webp,.heic,.heif,image/heic,image/heif"
          disabled={chapterFull}
          multiple
          onChange={(event) => {
            void addFiles(Array.from(event.currentTarget.files ?? []));
            event.currentTarget.value = "";
          }}
        />
        <label htmlFor="photo-upload">
          <span>Drop your photographs here</span>
          <small>
            {orderedPhotos.length} / {MAX_PHOTOS_PER_CHAPTER} photos · JPEG, PNG, WebP, HEIC, or HEIF
          </small>
          {chapterFull ? (
            <b>This chapter is full</b>
          ) : (
          <b>Choose Photos</b>
          )}
        </label>
      </section>

      {uploads.length > 0 && (
        <section className="upload-queue" aria-label="Upload progress" aria-live="polite">
          {uploads.map((upload) => (
            <div className="upload-queue-item" key={upload.id}>
              <div>
                <strong>{upload.name}</strong>
                <span>
                  {upload.stage === "queued" && "Waiting to upload..."}
                  {upload.stage === "converting" && upload.message}
                  {upload.stage === "uploading" && `Uploading ${upload.progress}%`}
                  {upload.stage === "processing" && "Creating WebP editions..."}
                  {upload.stage === "complete" && upload.message}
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
        {orderedPhotos.length === 0 ? (
          <div className="builder-empty">
            <p>No photos in this chapter yet.</p>
            <span>Add a few photographs to begin arranging the story.</span>
          </div>
        ) : (
          orderedPhotos.map((photo, index) => (
            <PhotoManagerCard
              key={photo.id}
              photo={photo}
              index={index}
              total={orderedPhotos.length}
              cover={coverPhotoId === photo.id}
              reordering={reordering}
              dragging={draggedPhotoId === photo.id}
              onDragStart={() => setDraggedPhotoId(photo.id)}
              onDragEnd={() => setDraggedPhotoId(null)}
              onDrop={() => dropPhoto(photo.id)}
              onSaveCaption={(caption) => saveCaption(photo.id, caption)}
              onMove={(direction) => movePhoto(photo.id, direction)}
              onSetCover={() => setCover(photo.id)}
              onDelete={() => removePhoto(photo.id)}
            />
          ))
        )}
      </section>

      <section className="chapter-danger-zone" aria-label="Chapter danger zone">
        <div>
          <h2>Delete chapter</h2>
          <p>Removes this chapter and all stored photo versions.</p>
        </div>
        {!confirmingChapterDelete ? (
          <button
            type="button"
            className="chapter-delete-trigger"
            onClick={() => setConfirmingChapterDelete(true)}
          >
            Delete Chapter
          </button>
        ) : (
          <div className="chapter-delete-confirm">
            <button
              type="button"
              disabled={deletingChapter}
              onClick={deleteChapter}
            >
              {deletingChapter
                ? "Deleting..."
                : "Delete chapter & all photos"}
            </button>
            <button
              type="button"
              disabled={deletingChapter}
              onClick={() => setConfirmingChapterDelete(false)}
            >
              Cancel
            </button>
          </div>
        )}
      </section>
    </main>
  );
}

function PhotoManagerCard({
  photo,
  index,
  total,
  cover,
  reordering,
  dragging,
  onDragStart,
  onDragEnd,
  onDrop,
  onSaveCaption,
  onMove,
  onSetCover,
  onDelete,
}: {
  photo: BuilderPhoto;
  index: number;
  total: number;
  cover: boolean;
  reordering: boolean;
  dragging: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDrop: () => void;
  onSaveCaption: (caption: string) => Promise<void>;
  onMove: (direction: "up" | "down") => void;
  onSetCover: () => Promise<void>;
  onDelete: () => Promise<void>;
}) {
  const [caption, setCaption] = useState(photo.caption ?? "");
  const [captionStatus, setCaptionStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  async function saveCaption() {
    if (captionStatus === "saving" || caption.trim() === (photo.caption ?? "")) return;
    setCaptionStatus("saving");
    try {
      await onSaveCaption(caption);
      setCaptionStatus("saved");
    } catch {
      setCaptionStatus("error");
    }
  }

  async function deletePhoto() {
    if (deleting) return;
    setDeleting(true);
    setDeleteError("");
    try {
      await onDelete();
    } catch (error) {
      setDeleteError(
        error instanceof Error ? error.message : "Unable to delete photo.",
      );
      setDeleting(false);
    }
  }

  return (
    <article
      className={`builder-photo-card ${dragging ? "builder-photo-card-dragging" : ""}`}
      draggable={!reordering && !deleting}
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => {
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDrop();
      }}
    >
      <div className="builder-photo">
        <Image
          src={photo.thumbUrl}
          alt={photo.alt || `Chapter photo ${index + 1}`}
          fill
          sizes="(min-width: 1200px) 28vw, (min-width: 720px) 44vw, 100vw"
          unoptimized
        />
        <span>{String(index + 1).padStart(2, "0")}</span>
        {cover && <strong className="builder-cover-badge">Cover</strong>}
      </div>
      <div className="builder-photo-controls">
        <div className="builder-caption-label">
          <label htmlFor={`caption-${photo.id}`}>Caption</label>
          <span aria-live="polite">
            {captionStatus === "saving" && "Saving..."}
            {captionStatus === "saved" && "Saved"}
            {captionStatus === "error" && "Could not save"}
          </span>
        </div>
        <textarea
          id={`caption-${photo.id}`}
          value={caption}
          onChange={(event) => {
            setCaption(event.target.value);
            setCaptionStatus("idle");
          }}
          onBlur={() => void saveCaption()}
          onKeyDown={(event) => {
            if (event.key === "Enter" && !event.shiftKey) {
              event.preventDefault();
              event.currentTarget.blur();
            }
          }}
          maxLength={500}
          placeholder="Add a quiet line about this photograph"
        />
        <div className="builder-photo-actions">
          <button type="button" disabled={cover} onClick={() => void onSetCover()}>
            {cover ? "Cover" : "Set as cover"}
          </button>
          <div>
            <button
              type="button"
              disabled={reordering || index === 0}
              onClick={() => onMove("up")}
              aria-label="Move photo up"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={reordering || index === total - 1}
              onClick={() => onMove("down")}
              aria-label="Move photo down"
            >
              ↓
            </button>
            {!confirmingDelete ? (
              <button
                type="button"
                disabled={deleting}
                onClick={() => setConfirmingDelete(true)}
                className="delete-photo"
                aria-label={`Delete photo ${index + 1}`}
              >
                <span aria-hidden="true">×</span>
              </button>
            ) : (
              <div className="builder-photo-delete-confirm">
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => void deletePhoto()}
                >
                  {deleting ? "Deleting..." : "Delete"}
                </button>
                <button
                  type="button"
                  disabled={deleting}
                  onClick={() => setConfirmingDelete(false)}
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        </div>
        {deleteError && <p className="builder-photo-delete-error">{deleteError}</p>}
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

function chapterDetailsEqual(left: ChapterDetails, right: ChapterDetails) {
  return (
    left.title === right.title &&
    left.subtitle === right.subtitle &&
    left.eventDate === right.eventDate &&
    left.visibility === right.visibility &&
    left.country === right.country &&
    left.city === right.city &&
    left.category === right.category
  );
}
