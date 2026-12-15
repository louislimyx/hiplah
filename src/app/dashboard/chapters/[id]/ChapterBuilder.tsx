"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  formatDateRange,
  getLocalTodayDateString,
  normalizeCreationDateRange,
  normalizeDateRange,
} from "@/lib/dates";
import { convertHeicToJpeg, isHeicFile } from "@/lib/heic-client";
import { resolveChapterCover } from "@/lib/data/chapters";
import { MAX_PHOTOS_PER_CHAPTER } from "@/lib/quotas";
import {
  MAX_CHAPTER_SUBTITLE_LENGTH,
  MAX_CHAPTER_TITLE_LENGTH,
} from "@/lib/quotas";
import { CHAPTER_CATEGORIES } from "@/lib/taxonomy";
import CountrySelect from "@/components/CountrySelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import type { Database } from "@/types/database";
import type { ChapterVisibility } from "@/types/database";
import { loadShareQrModal } from "@/lib/lazy-modals";
import type { Plan } from "@/lib/plan-types";
import WorkspaceMenu from "@/components/WorkspaceMenu";
import ProfileMenu from "@/components/ProfileMenu";
import DuplicateUploadModal, {
  type DuplicateUploadCandidate,
} from "@/components/DuplicateUploadModal";
import PhotoDropzone, { type UploadStatus } from "./PhotoDropzone";
import FailedUploadsPanel, { type FailedUpload } from "./FailedUploadsPanel";

const ShareQrModal = dynamic(loadShareQrModal, { ssr: false });

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type PhotoRow = Database["public"]["Tables"]["photos"]["Row"];

export type BuilderPhoto = Pick<
  PhotoRow,
  | "id"
  | "chapter_id"
  | "src"
  | "display_key"
  | "thumb_key"
  | "is_cover"
  | "file_size_bytes"
  | "file_hash"
  | "original_filename"
  | "alt"
  | "aspect_ratio"
  | "orientation"
  | "caption"
  | "taken_at"
  | "sort_order"
  | "created_at"
> & { thumbUrl: string; displayUrl: string };
export type BuilderSubchapter = ChapterRow & {
  photoCount: number;
  coverUrl: string | null;
  photos: BuilderPhoto[];
};

type CompletedUpload = {
  photo: BuilderPhoto;
  takenAt: string | null;
  fallbackTakenAt: string;
  originalName: string;
  selectionIndex: number;
  selectionId: string;
};

type PendingUpload = {
  id: string;
  file: File;
  uploadFileName: string;
  fileHash: string | null;
  lastModified: number;
  selectionIndex: number;
  targetChapterId: string;
};

type PendingUploadSelection = {
  sessionId: string;
  items: PendingUpload[];
  duplicates: DuplicateUploadCandidate[];
  uploadingCount: number;
  isParentTarget: boolean;
  targetChapterId: string;
};

type UploadSelectionSession = {
  id: string;
  isParentTarget: boolean;
  targetChapterId: string;
  unresolvedDuplicateIds: Set<string>;
  activeUploads: number;
  completedUploads: CompletedUpload[];
  finalized: boolean;
};

type ChapterDetails = {
  title: string;
  subtitle: string;
  eventDate: string;
  endDate: string;
  endDateCustomized: boolean;
  visibility: ChapterVisibility;
  allowDownloads: boolean;
  country: string;
  city: string;
  category: string;
};

export default function ChapterBuilder({
  chapter,
  photos,
  parent,
  subchapters: initialSubchapters,
  draft = false,
  initialSection,
  profileUsername,
  profileDisplayName,
  profileAvatarUrl,
  profileEmail,
  initialFavoriteCountries,
  initialLinkedTripPlan,
  standaloneTripPlans,
}: {
  chapter: ChapterRow;
  photos: BuilderPhoto[];
  parent: Pick<ChapterRow, "id" | "title"> | null;
  subchapters: BuilderSubchapter[];
  draft?: boolean;
  initialSection?: string;
  profileUsername: string | null;
  profileDisplayName: string | null;
  profileAvatarUrl: string | null;
  profileEmail: string | null;
  initialFavoriteCountries: string[];
  initialLinkedTripPlan: Plan | null;
  standaloneTripPlans: Plan[];
}) {
  const router = useRouter();
  const draftDateDefaultsApplied = useRef(false);
  const subchapterDateDefaultsApplied = useRef(false);
  const initialDetails = toChapterDetails(chapter);
  const [details, setDetails] = useState(initialDetails);
  const [savedDetails, setSavedDetails] = useState(initialDetails);
  const [metadataStatus, setMetadataStatus] = useState<
    "idle" | "saving" | "saved"
  >("idle");
  const [detailsError, setDetailsError] = useState("");
  const [draggedPhotoId, setDraggedPhotoId] = useState<string | null>(null);
  const [orderedPhotos, setOrderedPhotos] = useState(photos);
  const [parentPhotos, setParentPhotos] = useState(photos);
  const [coverPhotoId, setCoverPhotoId] = useState<string | null>(
    resolveChapterCover(photos)?.id ?? null,
  );
  const [parentUploads, setParentUploads] = useState<UploadStatus[]>([]);
  const [subchapterUploads, setSubchapterUploads] = useState<
    Record<string, UploadStatus[]>
  >({});
  const [failedUploads, setFailedUploads] = useState<FailedUpload[]>([]);
  const [pendingUploadSelection, setPendingUploadSelection] =
    useState<PendingUploadSelection | null>(null);
  const [duplicateActionError, setDuplicateActionError] = useState("");
  const failedPreviewUrls = useRef(new Set<string>());
  const uploadSelectionSessions = useRef(new Map<string, UploadSelectionSession>());
  const parentPhotosRef = useRef(parentPhotos);
  const [actionError, setActionError] = useState("");
  const [reordering, setReordering] = useState(false);
  const [sortingPhotos, setSortingPhotos] = useState(false);
  const [photoSortStatus, setPhotoSortStatus] = useState("");
  const [confirmingChapterDelete, setConfirmingChapterDelete] = useState(false);
  const [confirmingSubchapterDelete, setConfirmingSubchapterDelete] = useState(false);
  const [deletingChapter, setDeletingChapter] = useState(false);
  const [chapterId, setChapterId] = useState(chapter.id);
  const [chapterShareToken, setChapterShareToken] = useState(chapter.share_token);
  const [isDraft, setIsDraft] = useState(draft);
  const [subchapters, setSubchapters] = useState(initialSubchapters);
  const subchaptersRef = useRef(subchapters);
  const [selectedSubchapterId, setSelectedSubchapterId] = useState<string | null>(
    initialSection ?? initialSubchapters[0]?.id ?? null,
  );
  const [subchapterPending, setSubchapterPending] = useState(false);
  const [isCreatingSubchapter, setIsCreatingSubchapter] = useState(false);
  const [subchapterError, setSubchapterError] = useState("");
  const [qrMounted, setQrMounted] = useState(false);
  const [shareQr, setShareQr] = useState<{
    title: string;
    url: string;
    linkCopied: boolean;
  } | null>(null);
  const [linkedTripPlan, setLinkedTripPlan] = useState(initialLinkedTripPlan);
  const [planActionOpen, setPlanActionOpen] = useState(false);
  const [planActionPending, setPlanActionPending] = useState(false);
  const [planActionError, setPlanActionError] = useState("");
  const [existingPlanId, setExistingPlanId] = useState("");
  const [syncingFromPlan, setSyncingFromPlan] = useState(false);
  const [syncFromPlanStatus, setSyncFromPlanStatus] = useState("");
  const detailsDirty = !chapterDetailsEqual(details, savedDetails);
  const selectedSubchapter = subchapters.find(
    (subchapter) => subchapter.id === selectedSubchapterId,
  );
  const [subchapterDetails, setSubchapterDetails] = useState<ChapterDetails | null>(
    selectedSubchapter ? toChapterDetails(selectedSubchapter) : null,
  );
  const [newSubchapterDetails, setNewSubchapterDetails] = useState<ChapterDetails>({
    title: "",
    subtitle: "",
    eventDate: "",
    endDate: "",
    endDateCustomized: false,
    visibility: chapter.visibility,
    allowDownloads: chapter.allow_downloads,
    country: chapter.country ?? "",
    city: "",
    category: "",
  });

  useEffect(() => {
    parentPhotosRef.current = parentPhotos;
  }, [parentPhotos]);

  useEffect(() => {
    subchaptersRef.current = subchapters;
  }, [subchapters]);

  useEffect(() => {
    const previewUrls = failedPreviewUrls.current;
    return () => {
      previewUrls.forEach((url) => URL.revokeObjectURL(url));
      previewUrls.clear();
    };
  }, []);

  useEffect(() => {
    if (!draft || draftDateDefaultsApplied.current) return;
    draftDateDefaultsApplied.current = true;
    const today = getLocalTodayDateString();
    queueMicrotask(() => {
      setDetails((current) => ({
        ...current,
        eventDate: current.eventDate || today,
        endDate: current.endDate || today,
      }));
      setSavedDetails((current) => ({
        ...current,
        eventDate: current.eventDate || today,
        endDate: current.endDate || today,
      }));
    });
  }, [draft]);

  useEffect(() => {
    if (!isCreatingSubchapter || subchapterDateDefaultsApplied.current) return;
    subchapterDateDefaultsApplied.current = true;
    const today = getLocalTodayDateString();
    queueMicrotask(() =>
      setNewSubchapterDetails((current) => ({
        ...current,
        eventDate: current.eventDate || today,
        endDate: current.endDate || today,
      })),
    );
  }, [isCreatingSubchapter]);

  async function copyAndOpenQr(url: string, title: string) {
    setQrMounted(true);
    setShareQr({ title, url, linkCopied: false });
    const copied = await copyText(url);
    if (copied) {
      setShareQr((current) =>
        current?.url === url ? { ...current, linkCopied: true } : current,
      );
    }
  }

  async function ensureChapter(chapterDetails: ChapterDetails = details) {
    if (!isDraft && chapterId) return chapterId;
    const dateRange = normalizeCreationDateRange(
      chapterDetails.eventDate,
      chapterDetails.endDate,
    );
    if (dateRange.error) throw new Error(dateRange.error);
    const response = await fetch("/api/dashboard/chapters", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ...chapterDetails,
        eventDate: dateRange.start,
        endDate: dateRange.end,
        title: details.title.trim() || "Untitled Chapter",
      }),
    });
    const payload = (await response.json()) as {
      error?: string;
      chapter?: ChapterRow;
    };
    if (!response.ok || !payload.chapter) {
      throw new Error(payload.error ?? "Unable to create chapter.");
    }

    const createdDetails = toChapterDetails(payload.chapter);
    setDetails(createdDetails);
    setSavedDetails(createdDetails);
    setChapterId(payload.chapter.id);
    setChapterShareToken(payload.chapter.share_token);
    setIsDraft(false);
    window.history.replaceState(
      null,
      "",
      `/dashboard/chapters/${payload.chapter.id}`,
    );
    return payload.chapter.id;
  }

  async function createOrLinkPlan(body: Record<string, unknown>, planId?: string) {
    setPlanActionPending(true);
    setPlanActionError("");
    try {
      const response = await fetch(
        planId ? `/api/plans/${planId}/link` : "/api/plans",
        {
          method: planId ? "PATCH" : "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        },
      );
      const payload = (await response.json()) as {
        error?: string;
        plan?: Plan;
      };
      if (!response.ok || !payload.plan) {
        throw new Error(payload.error ?? "Unable to link a plan.");
      }
      setLinkedTripPlan(payload.plan);
      router.push(
        planId
          ? `/dashboard/plans/${payload.plan.id}`
          : `/dashboard/plans/${payload.plan.id}/edit`,
      );
    } catch (planError) {
      setPlanActionError(
        planError instanceof Error ? planError.message : "Unable to link a plan.",
      );
      setPlanActionPending(false);
    }
  }

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      const parentChapterId = chapter.id;
      setOrderedPhotos((current) =>
        mergeChapterPhotos(current, photos, parentChapterId),
      );
      setParentPhotos((current) =>
        mergeChapterPhotos(current, photos, parentChapterId),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [chapter.id, photos]);

  useEffect(() => {
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setSubchapters((current) =>
        initialSubchapters.map((incoming) => {
          const existing = current.find(
            (subchapter) => subchapter.id === incoming.id,
          );
          const mergedPhotos = mergeChapterPhotos(
            existing?.photos ?? [],
            incoming.photos,
            incoming.id,
          );
          return {
            ...incoming,
            photos: mergedPhotos,
            photoCount: mergedPhotos.length,
          };
        }),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [initialSubchapters]);

  useEffect(() => {
    const preventFileNavigation = (event: DragEvent) => {
      if (event.dataTransfer?.types.includes("Files")) event.preventDefault();
    };
    window.addEventListener("dragover", preventFileNavigation);
    window.addEventListener("drop", preventFileNavigation);
    return () => {
      window.removeEventListener("dragover", preventFileNavigation);
      window.removeEventListener("drop", preventFileNavigation);
    };
  }, []);

  async function saveChapterDetails(nextDetails: ChapterDetails = details) {
    if (
      (!isDraft && chapterDetailsEqual(nextDetails, savedDetails)) ||
      metadataStatus === "saving"
    ) {
      return;
    }
    if (!nextDetails.title.trim()) {
      setDetailsError("A chapter title is required.");
      setMetadataStatus("idle");
      return;
    }
    const dateRange = normalizeDateRange(
      nextDetails.eventDate,
      nextDetails.endDate,
    );
    if (dateRange.error) {
      setDetailsError(dateRange.error);
      setMetadataStatus("idle");
      return;
    }
    setMetadataStatus("saving");
    setDetailsError("");

    try {
      const targetChapterId = isDraft
        ? await ensureChapter(nextDetails)
        : chapterId;
      if (isDraft) {
        setSavedDetails(nextDetails);
        setMetadataStatus("saved");
        return;
      }
      const response = await fetch(`/api/dashboard/chapters/${targetChapterId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextDetails),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        chapter?: ChapterRow;
      };
      if (!response.ok || !payload.chapter) {
        throw new Error(payload.error ?? "Unable to save chapter details.");
      }

      const updated = toChapterDetails(payload.chapter);
      setDetails(updated);
      setSavedDetails(updated);
      setMetadataStatus("saved");
      router.refresh();
    } catch (error) {
      setMetadataStatus("idle");
      setDetailsError(
        error instanceof Error ? error.message : "Unable to save chapter details.",
      );
    }
  }

  async function syncFromLinkedPlan() {
    if (!linkedTripPlan || syncingFromPlan) return;
    setSyncingFromPlan(true);
    setSyncFromPlanStatus("");
    setActionError("");
    try {
      const response = await fetch(
        `/api/plans/${linkedTripPlan.id}/sync-chapter`,
        { method: "POST" },
      );
      const payload = (await response.json()) as {
        error?: string;
        updatedSubchapters?: number;
        createdSubchapters?: number;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to sync from plan.");
      }
      setSyncFromPlanStatus(
        `Synced from plan: ${payload.updatedSubchapters ?? 0} updated, ${payload.createdSubchapters ?? 0} created.`,
      );
      router.refresh();
    } catch (syncError) {
      setActionError(
        syncError instanceof Error
          ? syncError.message
          : "Unable to sync from plan.",
      );
    } finally {
      setSyncingFromPlan(false);
    }
  }

  async function addFiles(files: File[], targetChapterId: string) {
    const isParentTarget =
      targetChapterId === chapterId || targetChapterId === chapter.id;
    const targetSubchapter = subchapters.find(
      (subchapter) => subchapter.id === targetChapterId,
    );
    if (!isParentTarget && !targetSubchapter) {
      setActionError("Upload chapter not found.");
      return;
    }

    const targetPhotos = isParentTarget
      ? parentPhotosRef.current
      : targetSubchapter?.photos ?? [];
    const queuedCount = isParentTarget
      ? parentUploads.length
      : subchapterUploads[targetChapterId]?.length ?? 0;
    const reservedDuplicateCount =
      pendingUploadSelection?.targetChapterId === targetChapterId
        ? pendingUploadSelection.duplicates.length
        : 0;
    const remainingSlots =
      MAX_PHOTOS_PER_CHAPTER -
      targetPhotos.length -
      queuedCount -
      reservedDuplicateCount;
    if (remainingSlots <= 0) {
      setActionError(
        `This chapter has reached its ${MAX_PHOTOS_PER_CHAPTER}-photo limit.`,
      );
      return;
    }
    let resolvedTargetChapterId = targetChapterId;
    if (isParentTarget && isDraft) {
      try {
        resolvedTargetChapterId = await ensureChapter();
      } catch (error) {
        setActionError(
          error instanceof Error ? error.message : "Unable to create chapter.",
        );
        return;
      }
    }
    const eligibleFiles = files.filter((file) => file.size > 0);
    const imageFiles = eligibleFiles.slice(0, remainingSlots);
    if (imageFiles.length === 0) return;
    if (imageFiles.length < eligibleFiles.length) {
      setActionError(
        `Only ${remainingSlots} ${remainingSlots === 1 ? "photo can" : "photos can"} be added to this chapter.`,
      );
    } else {
      setActionError("");
    }

    const items = await Promise.all(
      imageFiles.map(async (file, selectionIndex): Promise<PendingUpload> => ({
        id: crypto.randomUUID(),
        file,
        uploadFileName: file.name,
        fileHash: await hashFile(file),
        lastModified: file.lastModified,
        selectionIndex,
        targetChapterId: resolvedTargetChapterId,
      })),
    );
    const occupiedNames = new Set(
      [
        ...targetPhotos.map((photo) => photo.original_filename),
        ...items.map((item) => item.file.name),
      ]
        .filter((name): name is string => Boolean(name))
        .map(normalizeFilename),
    );
    const duplicates: DuplicateUploadCandidate[] = [];
    const finalItems = items.map((item) => {
      const matchingPhoto = targetPhotos.find((photo) => {
        if (item.fileHash && photo.file_hash === item.fileHash) return true;
        if (!photo.file_hash) {
          return (
            normalizeFilename(photo.original_filename ?? "") ===
            normalizeFilename(item.file.name)
          );
        }
        return (
          !item.fileHash &&
          photo.original_filename &&
          normalizeFilename(photo.original_filename) ===
            normalizeFilename(item.file.name) &&
          photo.file_size_bytes === item.file.size
        );
      });
      const matchingItem = items
        .slice(0, item.selectionIndex)
        .find(
          (earlier) =>
            (item.fileHash !== null && earlier.fileHash === item.fileHash) ||
            (normalizeFilename(earlier.file.name) ===
              normalizeFilename(item.file.name) &&
              earlier.file.size === item.file.size),
        );
      if (!matchingPhoto && !matchingItem) return item;

      const uploadFileName = createCopyFilename(item.file.name, occupiedNames);
      occupiedNames.add(normalizeFilename(uploadFileName));
      duplicates.push({
        id: item.id,
        file: item.file,
        uploadFileName,
        exactHashMatch: Boolean(
          matchingPhoto?.file_hash &&
            item.fileHash &&
            matchingPhoto.file_hash === item.fileHash,
        ),
        existingPhoto: matchingPhoto
          ? {
              position:
                targetPhotos.findIndex((photo) => photo.id === matchingPhoto.id) + 1,
              filename: matchingPhoto.original_filename,
              displayUrl: matchingPhoto.displayUrl,
              thumbnailUrl: matchingPhoto.thumbUrl,
            }
          : undefined,
        earlierFile: matchingItem
          ? {
              file: matchingItem.file,
              label: "Earlier selection",
            }
          : undefined,
      });
      return { ...item, uploadFileName };
    });

    const duplicateIds = new Set(duplicates.map((duplicate) => duplicate.id));
    const uniqueItems = finalItems.filter((item) => !duplicateIds.has(item.id));
    const session: UploadSelectionSession = {
      id: crypto.randomUUID(),
      isParentTarget,
      targetChapterId: resolvedTargetChapterId,
      unresolvedDuplicateIds: duplicateIds,
      activeUploads: 0,
      completedUploads: [],
      finalized: false,
    };
    uploadSelectionSessions.current.set(session.id, session);
    if (duplicates.length > 0) {
      setDuplicateActionError("");
      setPendingUploadSelection({
        sessionId: session.id,
        items: finalItems,
        duplicates,
        uploadingCount: uniqueItems.length,
        isParentTarget,
        targetChapterId: resolvedTargetChapterId,
      });
    }
    startSelectionUploads(session, uniqueItems);
    if (duplicates.length === 0) {
      session.unresolvedDuplicateIds.clear();
      void finalizeSelectionUploads(session);
    }
  }

  function startSelectionUploads(
    session: UploadSelectionSession,
    items: PendingUpload[],
  ) {
    if (items.length === 0) return;
    appendUploads(
      session.isParentTarget,
      session.targetChapterId,
      items.map<UploadStatus>((item) => ({
        id: item.id,
        name: item.uploadFileName,
        progress: 0,
        stage: "queued",
      })),
    );
    session.activeUploads += items.length;
    for (const item of items) {
      void uploadItem(item, (patch) =>
        updateUpload(
          session.isParentTarget,
          session.targetChapterId,
          item.id,
          patch,
        ),
      )
        .then((completed) => {
          session.completedUploads.push(completed);
          updateUpload(
            session.isParentTarget,
            session.targetChapterId,
            completed.selectionId,
            {
              stage: "complete",
              progress: 100,
              message: "Added to chapter",
            },
          );
          window.setTimeout(
            () =>
              removeUpload(
                session.isParentTarget,
                session.targetChapterId,
                completed.selectionId,
              ),
            2200,
          );
        })
        .catch((error) => {
          preserveFailedUpload(item, uploadErrorMessage(error));
          removeUpload(
            session.isParentTarget,
            session.targetChapterId,
            item.id,
          );
        })
        .finally(() => {
          session.activeUploads -= 1;
          void finalizeSelectionUploads(session);
        });
    }
  }

  async function finalizeSelectionUploads(session: UploadSelectionSession) {
    if (
      session.finalized ||
      session.unresolvedDuplicateIds.size > 0 ||
      session.activeUploads > 0
    ) {
      return;
    }
    session.finalized = true;
    uploadSelectionSessions.current.delete(session.id);
    if (session.completedUploads.length > 0) {
      const sortedBatch = [...session.completedUploads].sort(
        compareCompletedUploads,
      );
      const existingPhotos = session.isParentTarget
        ? parentPhotosRef.current
        : subchaptersRef.current.find(
            (subchapter) => subchapter.id === session.targetChapterId,
          )?.photos ?? [];
      const persisted = session.isParentTarget
        ? await persistOrder([
            ...existingPhotos,
            ...sortedBatch.map((item) => item.photo),
          ])
        : await persistSubchapterOrder(session.targetChapterId, [
            ...existingPhotos,
            ...sortedBatch.map((item) => item.photo),
          ]);
      if (!persisted) {
        setActionError("Photos uploaded but their new order could not be saved.");
      }
    }
    router.refresh();
  }

  async function runUploadBatch(
    items: PendingUpload[],
    isParentTarget: boolean,
    targetChapterId: string,
    retry = false,
  ) {
    if (!retry) {
      appendUploads(
        isParentTarget,
        targetChapterId,
        items.map<UploadStatus>((item) => ({
          id: item.id,
          name: item.uploadFileName,
          progress: 0,
          stage: "queued",
        })),
      );
    }

    const completedPhotos = (
      await Promise.all(
        items.map(async (item) => {
          try {
            return await uploadItem(item, (patch) => {
              if (!retry) {
                updateUpload(
                  isParentTarget,
                  targetChapterId,
                  item.id,
                  patch,
                );
              }
            });
          } catch (error) {
            const errorMessage = uploadErrorMessage(error);
            if (retry) {
              updateFailedUpload(item.id, {
                errorMessage,
                retrying: false,
              });
            } else {
              preserveFailedUpload(item, errorMessage);
              removeUpload(isParentTarget, targetChapterId, item.id);
            }
            return null;
          }
        }),
      )
    ).filter((item): item is CompletedUpload => item !== null);

    if (completedPhotos.length > 0) {
      const sortedBatch = completedPhotos.sort(compareCompletedUploads);
      for (const completed of completedPhotos) {
        if (retry) {
          dismissFailedUpload(completed.selectionId);
        } else {
          updateUpload(isParentTarget, targetChapterId, completed.selectionId, {
            stage: "complete",
            progress: 100,
            message: "Added to chapter",
          });
          window.setTimeout(
            () =>
              removeUpload(
                isParentTarget,
                targetChapterId,
                completed.selectionId,
              ),
            2200,
          );
        }
      }
      const existingPhotos = isParentTarget
        ? parentPhotosRef.current
        : subchaptersRef.current.find(
            (subchapter) => subchapter.id === targetChapterId,
          )?.photos ?? [];
      const nextPhotos = [
        ...existingPhotos,
        ...sortedBatch.map((item) => item.photo),
      ];
      const persisted = isParentTarget
        ? await persistOrder(nextPhotos)
        : await persistSubchapterOrder(targetChapterId, nextPhotos);
      if (!persisted) {
        setActionError("Photos uploaded but their new order could not be saved.");
      }
    }
    router.refresh();
  }

  async function uploadItem(
    item: PendingUpload,
    onProgress: (patch: Partial<UploadStatus>) => void,
  ): Promise<CompletedUpload> {
    let uploadFile = item.file;
    if (isHeicFile(item.file)) {
      onProgress({ stage: "converting", message: undefined });
      uploadFile = await convertHeicToJpeg(item.file);
    }
    onProgress({
      name: item.uploadFileName,
      stage: "uploading",
      progress: 0,
      message: undefined,
    });
    const presignResponse = await fetchWithTimeout(
      "/api/uploads/presign",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetChapterId: item.targetChapterId,
          filename: item.uploadFileName,
          contentType: uploadFile.type,
          fileSize: uploadFile.size,
        }),
      },
      45_000,
    );
    if (!presignResponse.ok) {
      throw new UploadHttpError(
        await responseError(presignResponse),
        presignResponse.status,
      );
    }
    const { uploadUrl, originalKey } = (await presignResponse.json()) as {
      uploadUrl: string;
      originalKey: string;
    };
    await putWithProgress(uploadUrl, uploadFile, (progress) =>
      onProgress({ progress }),
    );
    onProgress({ progress: 100, stage: "processing" });
    const processResponse = await fetchWithTimeout(
      "/api/uploads/process",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetChapterId: item.targetChapterId,
          originalKey,
          fallbackTakenAt: new Date(item.lastModified).toISOString(),
          fileHash: item.fileHash,
          originalFilename: item.uploadFileName,
        }),
      },
      120_000,
    );
    if (!processResponse.ok) {
      throw new UploadHttpError(
        await responseError(processResponse),
        processResponse.status,
      );
    }
    const payload = (await processResponse.json()) as {
      photo?: BuilderPhoto;
      takenAt?: string | null;
      fallbackTakenAt?: string | null;
    };
    if (!payload.photo) throw new Error("The server did not return the photo.");
    return {
      photo: payload.photo,
      takenAt: payload.takenAt ?? payload.photo.taken_at,
      fallbackTakenAt:
        payload.fallbackTakenAt ?? new Date(item.lastModified).toISOString(),
      originalName: item.uploadFileName,
      selectionIndex: item.selectionIndex,
      selectionId: item.id,
    };
  }

  function preserveFailedUpload(item: PendingUpload, errorMessage: string) {
    const previewUrl = URL.createObjectURL(item.file);
    failedPreviewUrls.current.add(previewUrl);
    const failed: FailedUpload = {
      ...item,
      previewUrl,
      errorMessage,
      retrying: false,
    };
    setFailedUploads((current) => [
      ...current.filter((upload) => upload.id !== item.id),
      failed,
    ]);
  }

  function updateFailedUpload(id: string, patch: Partial<FailedUpload>) {
    setFailedUploads((current) =>
      current.map((upload) =>
        upload.id === id ? { ...upload, ...patch } : upload,
      ),
    );
  }

  function dismissFailedUpload(id: string) {
    const dismissed = failedUploads.find((upload) => upload.id === id);
    if (dismissed) revokePreviewUrl(dismissed.previewUrl);
    setFailedUploads((current) =>
      current.filter((upload) => upload.id !== id),
    );
  }

  function clearFailedUploads(targetChapterId: string) {
    failedUploads
      .filter((upload) => upload.targetChapterId === targetChapterId)
      .forEach((upload) => revokePreviewUrl(upload.previewUrl));
    setFailedUploads((current) =>
      current.filter((upload) => upload.targetChapterId !== targetChapterId),
    );
  }

  function revokePreviewUrl(url: string) {
    URL.revokeObjectURL(url);
    failedPreviewUrls.current.delete(url);
  }

  async function retryFailedUploads(items: FailedUpload[]) {
    const available = items.filter((item) => !item.retrying);
    if (available.length === 0) return;
    const ids = new Set(available.map((item) => item.id));
    setFailedUploads((current) =>
      current.map((item) =>
        ids.has(item.id) ? { ...item, retrying: true } : item,
      ),
    );
    const targetChapterId = available[0].targetChapterId;
    const isParentTarget = targetChapterId === chapterId;
    await runUploadBatch(
      available.map((item) => ({
        id: item.id,
        file: item.file,
        uploadFileName: item.uploadFileName,
        fileHash: item.fileHash,
        lastModified: item.lastModified,
        selectionIndex: item.selectionIndex,
        targetChapterId: item.targetChapterId,
      })),
      isParentTarget,
      targetChapterId,
      true,
    );
  }

  function currentSessionPhotos(session: UploadSelectionSession) {
    return session.isParentTarget
      ? parentPhotosRef.current
      : subchaptersRef.current.find(
          (subchapter) => subchapter.id === session.targetChapterId,
        )?.photos ?? [];
  }

  function canStartSessionItems(
    session: UploadSelectionSession,
    count: number,
  ) {
    const usedSlots =
      currentSessionPhotos(session).length +
      session.activeUploads +
      session.completedUploads.length;
    if (usedSlots + count <= MAX_PHOTOS_PER_CHAPTER) return true;
    setDuplicateActionError(
      `This chapter has reached its ${MAX_PHOTOS_PER_CHAPTER}-photo limit.`,
    );
    return false;
  }

  function resolveDuplicate(id: string, uploadAsCopy: boolean) {
    const pending = pendingUploadSelection;
    if (!pending) return;
    const session = uploadSelectionSessions.current.get(pending.sessionId);
    if (!session) return;
    const duplicate = pending.duplicates.find((item) => item.id === id);
    if (!duplicate) return;
    if (uploadAsCopy) {
      if (!canStartSessionItems(session, 1)) return;
      const item = pending.items.find((candidate) => candidate.id === id);
      if (!item) return;
      startSelectionUploads(session, [item]);
    }
    session.unresolvedDuplicateIds.delete(id);
    const remaining = pending.duplicates.filter((item) => item.id !== id);
    setDuplicateActionError("");
    setPendingUploadSelection(
      remaining.length > 0 ? { ...pending, duplicates: remaining } : null,
    );
    void finalizeSelectionUploads(session);
  }

  function resolveAllDuplicates(uploadAll: boolean) {
    const pending = pendingUploadSelection;
    if (!pending) return;
    const session = uploadSelectionSessions.current.get(pending.sessionId);
    if (!session) return;
    if (uploadAll) {
      if (!canStartSessionItems(session, pending.duplicates.length)) return;
      const remainingIds = new Set(
        pending.duplicates.map((duplicate) => duplicate.id),
      );
      startSelectionUploads(
        session,
        pending.items.filter((item) => remainingIds.has(item.id)),
      );
    }
    session.unresolvedDuplicateIds.clear();
    setDuplicateActionError("");
    setPendingUploadSelection(null);
    void finalizeSelectionUploads(session);
  }

  function dismissDuplicateSelection() {
    const pending = pendingUploadSelection;
    if (!pending) return;
    const session = uploadSelectionSessions.current.get(pending.sessionId);
    if (session) {
      session.unresolvedDuplicateIds.clear();
      void finalizeSelectionUploads(session);
    }
    setDuplicateActionError("");
    setPendingUploadSelection(null);
  }

  function appendUploads(
    isParentTarget: boolean,
    targetChapterId: string,
    uploads: UploadStatus[],
  ) {
    if (isParentTarget) {
      setParentUploads((current) => [...current, ...uploads]);
      return;
    }
    setSubchapterUploads((current) => ({
      ...current,
      [targetChapterId]: [...(current[targetChapterId] ?? []), ...uploads],
    }));
  }

  function updateUpload(
    isParentTarget: boolean,
    targetChapterId: string,
    id: string,
    patch: Partial<UploadStatus>,
  ) {
    const update = (uploads: UploadStatus[]) =>
      uploads.map((upload) =>
        upload.id === id ? { ...upload, ...patch } : upload,
      );
    if (isParentTarget) {
      setParentUploads(update);
      return;
    }
    setSubchapterUploads((current) => ({
      ...current,
      [targetChapterId]: update(current[targetChapterId] ?? []),
    }));
  }

  function removeUpload(
    isParentTarget: boolean,
    targetChapterId: string,
    id: string,
  ) {
    const remove = (uploads: UploadStatus[]) =>
      uploads.filter((upload) => upload.id !== id);
    if (isParentTarget) {
      setParentUploads(remove);
      return;
    }
    setSubchapterUploads((current) => ({
      ...current,
      [targetChapterId]: remove(current[targetChapterId] ?? []),
    }));
  }

  async function persistOrder(nextPhotos: BuilderPhoto[]) {
    if (reordering) return false;
      const previous = parentPhotosRef.current;
      parentPhotosRef.current = nextPhotos;
    setOrderedPhotos(nextPhotos);
    setParentPhotos(nextPhotos);
    setReordering(true);
    setActionError("");

    try {
      const response = await fetch(
        `/api/dashboard/chapters/${chapterId}/photos/reorder`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderedPhotoIds: nextPhotos.map((photo) => photo.id),
          }),
        },
      );
      if (!response.ok) throw new Error(await responseError(response));
      return true;
    } catch (error) {
      parentPhotosRef.current = previous;
      setOrderedPhotos(previous);
      setParentPhotos(previous);
      setActionError(
        error instanceof Error ? error.message : "Unable to reorder photos.",
      );
      return false;
    } finally {
      setReordering(false);
    }
  }

  async function persistSubchapterOrder(
    targetChapterId: string,
    nextPhotos: BuilderPhoto[],
  ) {
    const target = subchapters.find(
      (subchapter) => subchapter.id === targetChapterId,
    );
    if (!target) return false;
    const previous = target.photos;
    subchaptersRef.current = subchaptersRef.current.map((subchapter) =>
      subchapter.id === targetChapterId
        ? {
            ...subchapter,
            photos: nextPhotos,
            photoCount: nextPhotos.length,
          }
        : subchapter,
    );
    setSubchapters((current) =>
      current.map((subchapter) =>
        subchapter.id === targetChapterId
          ? {
              ...subchapter,
              photos: nextPhotos,
              photoCount: nextPhotos.length,
            }
          : subchapter,
      ),
    );
    const response = await fetch(
      `/api/dashboard/chapters/${targetChapterId}/photos/reorder`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          orderedPhotoIds: nextPhotos.map((photo) => photo.id),
        }),
      },
    );
    if (response.ok) return true;
    subchaptersRef.current = subchaptersRef.current.map((subchapter) =>
      subchapter.id === targetChapterId
        ? { ...subchapter, photos: previous, photoCount: previous.length }
        : subchapter,
    );
    setSubchapters((current) =>
      current.map((subchapter) =>
        subchapter.id === targetChapterId
          ? { ...subchapter, photos: previous, photoCount: previous.length }
          : subchapter,
      ),
    );
    setActionError(await responseError(response));
    return false;
  }

  async function sortPhotosByTakenTime(
    chapterToSort: "parent" | "subchapter",
  ) {
    if (sortingPhotos || reordering) return;
    const currentPhotos =
      chapterToSort === "parent"
        ? parentPhotos
        : selectedSubchapter?.photos ?? [];
    if (currentPhotos.length < 2) return;
    setSortingPhotos(true);
    setPhotoSortStatus("");
    const missingCount = currentPhotos.filter((photo) => !photo.taken_at).length;
    const sortedPhotos = [...currentPhotos].sort(compareStoredTakenTimes);
    const sorted =
      chapterToSort === "parent"
        ? await persistOrder(sortedPhotos)
        : await persistSubchapterOrder(
            selectedSubchapter!.id,
            sortedPhotos,
          );
    if (sorted) {
      setPhotoSortStatus(
        missingCount
          ? `Sorted by time taken (${missingCount} without date kept at end)`
          : "Sorted by time taken",
      );
      window.setTimeout(() => setPhotoSortStatus(""), 3000);
    }
    setSortingPhotos(false);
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
      `/api/dashboard/chapters/${chapterId}/photos/${photoId}`,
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
    setParentPhotos((current) =>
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
      const response = await fetch(`/api/dashboard/chapters/${chapterId}/cover`, {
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
      `/api/dashboard/chapters/${chapterId}/photos/${photoId}`,
      { method: "DELETE" },
    );
    if (!response.ok) throw new Error(await responseError(response));
    const remainingPhotos = orderedPhotos.filter((photo) => photo.id !== photoId);
    setOrderedPhotos(remainingPhotos);
    setParentPhotos(remainingPhotos);
    if (coverPhotoId === photoId) {
      setCoverPhotoId(remainingPhotos[0]?.id ?? null);
    }
  }

  async function deleteChapter() {
    if (deletingChapter) return;
    setDeletingChapter(true);
    setActionError("");
    try {
      const response = await fetch(`/api/dashboard/chapters/${chapterId}`, {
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

  async function createSubchapter() {
    if (subchapterPending) return;
    const dateRange = normalizeCreationDateRange(
      newSubchapterDetails.eventDate,
      newSubchapterDetails.endDate,
    );
    if (dateRange.error) {
      setSubchapterError(dateRange.error);
      return;
    }
    setSubchapterPending(true);
    setSubchapterError("");
    try {
      const parentChapterId = await ensureChapter();
      const response = await fetch("/api/dashboard/chapters", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          parentChapterId,
          title: newSubchapterDetails.title,
          subtitle: newSubchapterDetails.subtitle,
          city: newSubchapterDetails.city,
          category: newSubchapterDetails.category,
          eventDate: dateRange.start,
          endDate: dateRange.end,
          visibility: newSubchapterDetails.visibility,
        }),
      });
      const payload = (await response.json()) as {
        error?: string;
        chapter?: ChapterRow;
      };
      if (!response.ok || !payload.chapter) {
        throw new Error(payload.error ?? "Unable to add subchapter.");
      }
      const created = {
        ...payload.chapter,
        photoCount: 0,
        coverUrl: null,
        photos: [],
      } satisfies BuilderSubchapter;
      setSubchapters((current) => [...current, created]);
      setSelectedSubchapterId(created.id);
      setSubchapterDetails(toChapterDetails(created));
      setIsCreatingSubchapter(false);
      subchapterDateDefaultsApplied.current = false;
      setNewSubchapterDetails({
        title: "",
        subtitle: "",
        eventDate: "",
        endDate: "",
        endDateCustomized: false,
        visibility: chapter.visibility,
        allowDownloads: details.allowDownloads,
        country: chapter.country ?? "",
        city: "",
        category: "",
      });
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
          `/api/dashboard/chapters/${chapterId}/subchapters/reorder`,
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

  function selectSubchapter(subchapter: BuilderSubchapter) {
    setSelectedSubchapterId(subchapter.id);
    setSubchapterDetails(toChapterDetails(subchapter));
    setIsCreatingSubchapter(false);
    setConfirmingSubchapterDelete(false);
  }

  async function deleteSelectedSubchapter() {
      if (!selectedSubchapter) return;
      const response = await fetch(
        `/api/dashboard/chapters/${selectedSubchapter.id}`,
        { method: "DELETE" },
      );
      if (!response.ok) throw new Error(await responseError(response));
      setSubchapters((current) =>
        current.filter((item) => item.id !== selectedSubchapter.id),
      );
      const next = subchapters.find((item) => item.id !== selectedSubchapter.id);
      setSelectedSubchapterId(next?.id ?? null);
      setSubchapterDetails(next ? toChapterDetails(next) : null);
      setConfirmingSubchapterDelete(false);
  }

  function updateSelectedSubPhotos(
    updater: (photos: BuilderPhoto[]) => BuilderPhoto[],
  ) {
    if (!selectedSubchapterId) return;
    setSubchapters((current) =>
      current.map((subchapter) =>
        subchapter.id === selectedSubchapterId
          ? {
              ...subchapter,
              photos: updater(subchapter.photos),
              photoCount: updater(subchapter.photos).length,
            }
          : subchapter,
      ),
    );
  }

  async function saveSubchapterDetails() {
    if (!selectedSubchapter || !subchapterDetails) return;
    const dateRange = normalizeDateRange(
      subchapterDetails.eventDate,
      subchapterDetails.endDate,
    );
    if (dateRange.error) {
      setSubchapterError(dateRange.error);
      return;
    }
    setSubchapterError("");
    try {
      const response = await fetch(
        `/api/dashboard/chapters/${selectedSubchapter.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ...subchapterDetails,
            eventDate: dateRange.start,
            endDate: dateRange.end,
          }),
        },
      );
      const payload = (await response.json()) as {
        error?: string;
        chapter?: ChapterRow;
      };
      if (!response.ok || !payload.chapter) {
        throw new Error(payload.error ?? "Unable to save subchapter.");
      }
      const saved = payload.chapter;
      setSubchapters((current) =>
        current.map((subchapter) =>
          subchapter.id === saved.id ? { ...subchapter, ...saved } : subchapter,
        ),
      );
      setSubchapterDetails(toChapterDetails(saved));
    } catch (error) {
      setSubchapterError(
        error instanceof Error ? error.message : "Unable to save subchapter.",
      );
    }
  }

  async function mutateSubchapterPhoto(
    action: "caption" | "cover" | "delete",
    photoId: string,
    caption = "",
  ) {
    if (!selectedSubchapter) return;
    const path =
      action === "cover"
        ? `/api/dashboard/chapters/${selectedSubchapter.id}/cover`
        : `/api/dashboard/chapters/${selectedSubchapter.id}/photos/${photoId}`;
    const response = await fetch(path, {
      method: action === "delete" ? "DELETE" : "PATCH",
      headers: action === "delete" ? undefined : { "Content-Type": "application/json" },
      body:
        action === "delete"
          ? undefined
          : JSON.stringify(
              action === "cover"
                ? { photoId }
                : { caption: caption.trim() || null },
            ),
    });
    if (!response.ok) throw new Error(await responseError(response));
    updateSelectedSubPhotos((photos) => {
      if (action === "delete") return photos.filter((photo) => photo.id !== photoId);
      return photos.map((photo) =>
        photo.id === photoId
          ? action === "caption"
            ? { ...photo, caption: caption.trim() || null }
            : { ...photo, is_cover: true }
          : action === "cover"
            ? { ...photo, is_cover: false }
            : photo,
      );
    });
  }

  async function reorderSubchapterPhotos(nextPhotos: BuilderPhoto[]) {
    if (!selectedSubchapter) return;
    const previous = selectedSubchapter.photos;
    updateSelectedSubPhotos(() => nextPhotos);
    const response = await fetch(
      `/api/dashboard/chapters/${selectedSubchapter.id}/photos/reorder`,
      {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderedPhotoIds: nextPhotos.map((photo) => photo.id) }),
      },
    );
    if (!response.ok) updateSelectedSubPhotos(() => previous);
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
        <div className="builder-header-actions">
          <Link className="builder-back-link" href="/dashboard">← Dashboard</Link>
          {!isDraft && (
            <Link className="builder-view-link" href={`/c/${chapterShareToken}`}>
              View Chapter
            </Link>
          )}
          <ProfileMenu
            displayName={profileDisplayName}
            username={profileUsername}
            avatarUrl={profileAvatarUrl}
            email={profileEmail}
          />
          <WorkspaceMenu />
        </div>
      </header>

      <section className="builder-title">
        {parent && (
          <Link className="builder-parent-link" href={`/dashboard/chapters/${parent.id}`}>
            ← Back to {parent.title}
          </Link>
        )}
        <p className="chapter-kicker">Chapter builder</p>
        <input
          className="instant-title-input main-chapter-title-input"
          aria-label="Chapter title"
          value={details.title}
          maxLength={MAX_CHAPTER_TITLE_LENGTH}
          onChange={(event) => {
            setDetails((current) => ({ ...current, title: event.target.value }));
            setMetadataStatus("idle");
          }}
          placeholder="Add a caption..."
          autoFocus={isDraft}
        />
        <ChapterLengthCounter
          length={details.title.length}
          max={MAX_CHAPTER_TITLE_LENGTH}
        />
        <input
          className="instant-subtitle-input"
          aria-label="Chapter subtitle"
          value={details.subtitle}
          maxLength={MAX_CHAPTER_SUBTITLE_LENGTH}
          onChange={(event) => {
            setDetails((current) => ({ ...current, subtitle: event.target.value }));
            setMetadataStatus("idle");
          }}
          placeholder="Set the scene..."
        />
        <ChapterLengthCounter
          length={details.subtitle.length}
          max={MAX_CHAPTER_SUBTITLE_LENGTH}
        />
      </section>

      <div className="builder-detail-actions">
        {!isDraft && (
          linkedTripPlan ? (
            <>
              <Link
                className="builder-plan-action"
                href={`/dashboard/plans/${linkedTripPlan.id}`}
              >
                Chapter Plan ({linkedTripPlan.day_count ?? 0} days)
              </Link>
              {!chapter.parent_chapter_id && (
                <button
                  className="builder-sync-plan-action"
                  type="button"
                  disabled={syncingFromPlan}
                  onClick={() => void syncFromLinkedPlan()}
                >
                  {syncingFromPlan ? "Syncing..." : "Sync from Plan"}
                </button>
              )}
            </>
          ) : (
            <button
              className="builder-plan-action"
              type="button"
              onClick={() => setPlanActionOpen(true)}
            >
              Chapter Plan
            </button>
          )
        )}
        {!isDraft && (
          <button
            type="button"
            onMouseEnter={() => void loadShareQrModal()}
            onFocus={() => void loadShareQrModal()}
            onClick={() =>
              void copyAndOpenQr(
                `${window.location.origin}/c/${chapterShareToken}`,
                details.title.trim() || chapter.title,
              )
            }
          >
            Copy Link
          </button>
        )}
      </div>
      {syncFromPlanStatus && (
        <p className="builder-plan-sync-status" role="status">
          {syncFromPlanStatus}
        </p>
      )}
      {planActionOpen && (
        <section className="builder-plan-popover" aria-label="Link a plan">
          <div>
            <p className="chapter-kicker">CHAPTER PLAN</p>
            <h2>Plan this chapter</h2>
            <button
              className="builder-plan-close"
              type="button"
              aria-label="Close chapter plan options"
              onClick={() => setPlanActionOpen(false)}
            >
              Close
            </button>
          </div>
          <button
            className="builder-plan-create"
            type="button"
            disabled={planActionPending}
            onClick={() =>
              void createOrLinkPlan({
                title: details.title.trim() || chapter.title,
                country: details.country,
                start_date: details.eventDate,
                end_date: details.endDate,
                chapterId: chapter.id,
              })
            }
          >
            {planActionPending ? "Working..." : "Create linked plan"}
          </button>
          <p>Uses the chapter title, country, and dates.</p>
          {standaloneTripPlans.length > 0 && (
            <div className="builder-plan-existing">
              <label>
                <span>Link existing plan</span>
                <select
                  value={existingPlanId}
                  onChange={(event) => setExistingPlanId(event.target.value)}
                >
                  <option value="">Choose a standalone plan</option>
                  {standaloneTripPlans.map((plan) => (
                    <option value={plan.id} key={plan.id}>{plan.title}</option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                disabled={!existingPlanId || planActionPending}
                onClick={() =>
                  void createOrLinkPlan({ chapterId: chapter.id }, existingPlanId)
                }
              >
                Link Plan
              </button>
            </div>
          )}
          {planActionError && <p className="chapter-details-error">{planActionError}</p>}
        </section>
      )}

      <section className="draft-metadata-strip" aria-label="Chapter metadata">
          <CountrySelect
            value={details.country}
            initialFavoriteCountries={initialFavoriteCountries}
            onChange={(country) => {
              setDetails((current) => ({ ...current, country }));
              setMetadataStatus("idle");
            }}
          />
          <label>
            Category
            <select
              value={details.category}
              onChange={(event) =>
                {
                  setDetails((current) => ({
                    ...current,
                    category: event.target.value,
                  }));
                  setMetadataStatus("idle");
                }
              }
            >
              <option value="">Not set</option>
              {CHAPTER_CATEGORIES.map((category) => (
                <option value={category} key={category}>{category}</option>
              ))}
            </select>
          </label>
          <DateRangeSelect
            startDate={details.eventDate}
            endDate={details.endDate}
            onChange={(eventDate, endDate) => {
              setDetails((current) => ({
                ...current,
                eventDate,
                endDate,
                endDateCustomized: endDate !== eventDate,
              }));
              setDetailsError("");
              setMetadataStatus("idle");
            }}
          />
          <label>
            Visibility
            <select
              value={details.visibility}
              onChange={(event) =>
                {
                  setDetails((current) => ({
                    ...current,
                    visibility: event.target.value as ChapterDetails["visibility"],
                  }));
                  setMetadataStatus("idle");
                }
              }
            >
              <option value="private">Private</option>
              <option value="shareable">Link-only</option>
              <option value="profile">On Profile</option>
            </select>
          </label>
          <label>
            Downloads
            <select
              value={String(details.allowDownloads)}
              onChange={(event) => {
                setDetails((current) => ({
                  ...current,
                  allowDownloads: event.target.value === "true",
                }));
                setMetadataStatus("idle");
              }}
            >
              <option value="true">Everyone</option>
              <option value="false">Only me</option>
            </select>
          </label>
          <div className="chapter-metadata-actions">
            <span aria-live="polite">
              {metadataStatus === "saved" && !detailsDirty ? "Saved" : ""}
            </span>
            <button
              type="button"
              disabled={
                metadataStatus === "saving" || (!isDraft && !detailsDirty)
              }
              onClick={() => void saveChapterDetails()}
            >
              {metadataStatus === "saving"
                ? "Saving..."
                : isDraft
                  ? "Create Chapter"
                  : "Save Changes"}
            </button>
          </div>
        </section>
        {details.visibility === "profile" && !profileUsername && (
          <p className="chapter-profile-visibility-note">
            Set a username in{" "}
            <Link href="/dashboard/profile">Profile Settings</Link> so this chapter
            appears on your profile.
          </p>
        )}
        {detailsError && <p className="chapter-details-error" role="alert">{detailsError}</p>}

      <section className="main-chapter-zone" aria-labelledby="main-chapter-photos-title">
        <h2 className="visually-hidden" id="main-chapter-photos-title">Main chapter photos</h2>
        <ParentPhotoWorkspace
          targetChapterId={chapterId}
          title={details.title}
          photos={parentPhotos}
          uploads={parentUploads}
          failedUploads={failedUploads.filter(
            (upload) => upload.targetChapterId === chapterId,
          )}
          compact={subchapters.length > 0}
          actionError={actionError}
          coverPhotoId={coverPhotoId}
          reordering={reordering}
          sorting={sortingPhotos || parentUploads.length > 0}
          sortStatus={photoSortStatus}
          draggedPhotoId={draggedPhotoId}
          onFiles={addFiles}
          onDragPhoto={setDraggedPhotoId}
          onDropPhoto={dropPhoto}
          onSaveCaption={saveCaption}
          onMove={movePhoto}
          onSetCover={setCover}
          onDelete={removePhoto}
          onSort={() => void sortPhotosByTakenTime("parent")}
          onRetryFailed={(upload) => void retryFailedUploads([upload])}
          onRetryAllFailed={(items) => void retryFailedUploads(items)}
          onDismissFailed={dismissFailedUpload}
          onClearFailed={() => clearFailedUploads(chapterId)}
        />
      </section>

      <section className="subchapters-zone" aria-labelledby="subchapters-heading-zone">
        <div className="subchapters-zone-heading">
          <h2 id="subchapters-heading-zone">
            Subchapters
            {subchapters.length === 0 && <InfoTooltip align="left" />}
          </h2>
          {subchapters.length === 0 && (
            <button type="button" onClick={() => setIsCreatingSubchapter(true)}>+ Add subchapter</button>
          )}
        </div>
      <div className={`builder-workspace ${subchapters.length ? "builder-workspace-split" : ""}`}>
      {!chapter.parent_chapter_id && subchapters.length > 0 && (
        <aside className="builder-subchapters" aria-labelledby="subchapters-title">
          <div className="builder-subchapters-heading">
            <div>
              <p className="chapter-kicker">Chapter structure</p>
              <h2 id="subchapters-title">
                Subchapters <InfoTooltip align="left" />
              </h2>
            </div>
            <span>
              {subchapters.length}{" "}
              {subchapters.length === 1 ? "subchapter" : "subchapters"}
            </span>
          </div>
          {subchapterError && <p className="builder-error" role="alert">{subchapterError}</p>}
          <div className="subchapter-list">
            {subchapters.map((subchapter, index) => (
              <article
                className={`subchapter-card ${selectedSubchapterId === subchapter.id ? "subchapter-card-active" : ""}`}
                key={subchapter.id}
                onClick={() => selectSubchapter(subchapter)}
                onKeyDown={(event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    selectSubchapter(subchapter);
                  }
                }}
                role="button"
                tabIndex={0}
              >
                <span className="subchapter-copy">
                  <strong>{subchapter.title}</strong>
                  {subchapter.city && <small>{subchapter.city}</small>}
                  <small>{subchapter.photoCount} {subchapter.photoCount === 1 ? "photo" : "photos"}</small>
                </span>
                <span className="subchapter-order">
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
                </span>
              </article>
            ))}
          </div>
          <div className="subchapter-add-control">
            <button
              type="button"
              className="subchapter-add-button"
              onClick={() => setIsCreatingSubchapter((current) => !current)}
            >
              {isCreatingSubchapter ? "Close" : "+ Add subchapter"}
            </button>
          </div>
        </aside>
      )}

      <div className="builder-canvas">
      {isCreatingSubchapter && (
        <EditorialSubchapterForm
          details={newSubchapterDetails}
          onChange={setNewSubchapterDetails}
          pending={subchapterPending}
          onSubmit={createSubchapter}
          onCancel={() => setIsCreatingSubchapter(false)}
        />
      )}
      {!isCreatingSubchapter && selectedSubchapter && subchapterDetails && (
        <div className="active-section-bar">
          <div>
            <strong>{selectedSubchapter.title}</strong>
            <span>{[
              selectedSubchapter.city,
              selectedSubchapter.category,
              formatDateRange(
                selectedSubchapter.event_date,
                selectedSubchapter.end_date,
                "",
              ),
            ].filter(Boolean).join(" · ")}</span>
          </div>
          <div className="active-section-actions">
            <button
              type="button"
              onMouseEnter={() => void loadShareQrModal()}
              onFocus={() => void loadShareQrModal()}
              onClick={() =>
                void copyAndOpenQr(
                  `${window.location.origin}/c/${selectedSubchapter.share_token}`,
                  selectedSubchapter.title,
                )
              }
            >
              Copy Link
            </button>
            {!confirmingSubchapterDelete ? (
              <button type="button" onClick={() => setConfirmingSubchapterDelete(true)}>
                Delete
              </button>
            ) : (
              <>
                <button type="button" onClick={() => void deleteSelectedSubchapter()}>
                  Confirm Delete
                </button>
                <button type="button" onClick={() => setConfirmingSubchapterDelete(false)}>
                  Cancel
                </button>
              </>
            )}
          </div>
        </div>
      )}
      {!isCreatingSubchapter && selectedSubchapter && subchapterDetails && (
        <SubchapterEditor
          details={subchapterDetails}
          onChange={setSubchapterDetails}
          onSave={() => void saveSubchapterDetails()}
          photos={selectedSubchapter.photos}
          targetChapterId={selectedSubchapter.id}
          uploads={subchapterUploads[selectedSubchapter.id] ?? []}
          failedUploads={failedUploads.filter(
            (upload) => upload.targetChapterId === selectedSubchapter.id,
          )}
          sorting={
            sortingPhotos ||
            (subchapterUploads[selectedSubchapter.id]?.length ?? 0) > 0
          }
          sortStatus={photoSortStatus}
          onFiles={addFiles}
          onSaveCaption={(photoId, caption) => mutateSubchapterPhoto("caption", photoId, caption)}
          onSetCover={(photoId) => mutateSubchapterPhoto("cover", photoId)}
          onDelete={(photoId) => mutateSubchapterPhoto("delete", photoId)}
          onReorder={reorderSubchapterPhotos}
          onSort={() => void sortPhotosByTakenTime("subchapter")}
          onRetryFailed={(upload) => void retryFailedUploads([upload])}
          onRetryAllFailed={(items) => void retryFailedUploads(items)}
          onDismissFailed={dismissFailedUpload}
          onClearFailed={() => clearFailedUploads(selectedSubchapter.id)}
        />
      )}
      </div>
      </div>
      </section>

      <div className="builder-bottom-actions">
        {!isDraft && (
          <Link href={`/c/${chapterShareToken}`}>Done &amp; View Chapter</Link>
        )}
      </div>
      {qrMounted && (
        <ShareQrModal
          isOpen={Boolean(shareQr)}
          onClose={() => setShareQr(null)}
          url={shareQr?.url ?? ""}
          title={shareQr?.title}
          linkCopied={shareQr?.linkCopied}
        />
      )}
      {pendingUploadSelection && (
        <DuplicateUploadModal
          duplicates={pendingUploadSelection.duplicates}
          uploadingCount={pendingUploadSelection.uploadingCount}
          error={duplicateActionError}
          onClose={dismissDuplicateSelection}
          onUploadCopy={(id) => resolveDuplicate(id, true)}
          onSkip={(id) => resolveDuplicate(id, false)}
          onUploadAllCopies={() => resolveAllDuplicates(true)}
          onSkipAll={() => resolveAllDuplicates(false)}
        />
      )}

      {!isDraft && <section className="chapter-danger-zone" aria-label="Chapter danger zone">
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
      </section>}
    </main>
  );
}

function ParentPhotoWorkspace({
  targetChapterId,
  title,
  photos,
  uploads,
  failedUploads,
  compact,
  actionError,
  coverPhotoId,
  reordering,
  sorting,
  sortStatus,
  draggedPhotoId,
  onFiles,
  onDragPhoto,
  onDropPhoto,
  onSaveCaption,
  onMove,
  onSetCover,
  onDelete,
  onSort,
  onRetryFailed,
  onRetryAllFailed,
  onDismissFailed,
  onClearFailed,
}: {
  targetChapterId: string;
  title: string;
  photos: BuilderPhoto[];
  uploads: UploadStatus[];
  failedUploads: FailedUpload[];
  compact: boolean;
  actionError: string;
  coverPhotoId: string | null;
  reordering: boolean;
  sorting: boolean;
  sortStatus: string;
  draggedPhotoId: string | null;
  onFiles: (files: File[], targetChapterId: string) => void;
  onDragPhoto: (photoId: string | null) => void;
  onDropPhoto: (photoId: string) => void;
  onSaveCaption: (photoId: string, caption: string) => Promise<void>;
  onMove: (photoId: string, direction: "up" | "down") => void;
  onSetCover: (photoId: string) => Promise<void>;
  onDelete: (photoId: string) => Promise<void>;
  onSort: () => void;
  onRetryFailed: (upload: FailedUpload) => void;
  onRetryAllFailed: (uploads: FailedUpload[]) => void;
  onDismissFailed: (id: string) => void;
  onClearFailed: () => void;
}) {
  return (
    <>
      <PhotoDropzone
        targetChapterId={targetChapterId}
        targetTitle={title}
        photoCount={photos.length}
        uploads={uploads}
        onFiles={onFiles}
        compact={compact}
      />
      <FailedUploadsPanel
        uploads={failedUploads}
        onRetry={onRetryFailed}
        onRetryAll={onRetryAllFailed}
        onDismiss={onDismissFailed}
        onClear={onClearFailed}
      />
      {actionError && <p className="builder-error" role="alert">{actionError}</p>}
      <PhotoSortToolbar
        photoCount={photos.length}
        disabled={sorting || reordering}
        status={sortStatus}
        onSort={onSort}
      />
      {photos.length > 0 && (
        <section className="builder-photo-grid" aria-label="Main chapter photos">
          {photos.map((photo, index) => (
            <PhotoManagerCard
              key={photo.id}
              photo={photo}
              index={index}
              total={photos.length}
              cover={coverPhotoId === photo.id}
              reordering={reordering}
              dragging={draggedPhotoId === photo.id}
              onDragStart={() => onDragPhoto(photo.id)}
              onDragEnd={() => onDragPhoto(null)}
              onDrop={() => onDropPhoto(photo.id)}
              onSaveCaption={(caption) => onSaveCaption(photo.id, caption)}
              onMove={(direction) => onMove(photo.id, direction)}
              onSetCover={() => onSetCover(photo.id)}
              onDelete={() => onDelete(photo.id)}
            />
          ))}
        </section>
      )}
    </>
  );
}

function PhotoSortToolbar({
  photoCount,
  disabled,
  status,
  onSort,
}: {
  photoCount: number;
  disabled: boolean;
  status: string;
  onSort: () => void;
}) {
  if (photoCount === 0) return null;
  return (
    <div className="photo-sort-toolbar">
      <span role="status" aria-live="polite">{status}</span>
      <button
        type="button"
        disabled={disabled || photoCount < 2}
        onClick={onSort}
      >
        Sort by time taken
      </button>
    </div>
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

function InfoTooltip({ align = "left" }: { align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <span className="info-tooltip" ref={rootRef}>
      <button
        type="button"
        aria-label="About chapters and subchapters"
        aria-expanded={open}
        onClick={(event) => {
          event.stopPropagation();
          setOpen((current) => !current);
        }}
      >
        i
      </button>
      <span
        className={`info-tooltip-card info-tooltip-card-${align}`}
        role="tooltip"
        data-open={open}
      >
        Use a chapter for a trip or event, and add subchapters to organize
        photos by day or stop under one link.
      </span>
    </span>
  );
}

function toChapterDetails(chapter: ChapterRow): ChapterDetails {
  const eventDate = chapter.event_date ?? getLocalTodayDateString();
  const endDate = chapter.end_date ?? eventDate;
  return {
    title: chapter.title,
    subtitle: chapter.subtitle ?? "",
    eventDate,
    endDate,
    endDateCustomized: Boolean(chapter.end_date && chapter.end_date !== eventDate),
    visibility: chapter.visibility,
    allowDownloads: chapter.allow_downloads,
    country: chapter.country ?? "",
    city: chapter.city ?? "",
    category: chapter.category ?? "",
  };
}

function EditorialSubchapterForm({
  details,
  onChange,
  pending,
  onSubmit,
  onCancel,
}: {
  details: ChapterDetails;
  onChange: (details: ChapterDetails) => void;
  pending: boolean;
  onSubmit: () => Promise<void>;
  onCancel: () => void;
}) {
  return (
    <div className="editorial-subchapter-card">
      <input
        className="instant-title-input subchapter-title-input"
        value={details.title}
        maxLength={MAX_CHAPTER_TITLE_LENGTH}
        onChange={(event) => onChange({ ...details, title: event.target.value })}
        placeholder="Name this subchapter..."
        autoFocus
      />
      <ChapterLengthCounter
        length={details.title.length}
        max={MAX_CHAPTER_TITLE_LENGTH}
      />
      <input
        className="instant-subtitle-input"
        value={details.subtitle}
        maxLength={MAX_CHAPTER_SUBTITLE_LENGTH}
        onChange={(event) => onChange({ ...details, subtitle: event.target.value })}
        placeholder="Set the scene..."
      />
      <ChapterLengthCounter
        length={details.subtitle.length}
        max={MAX_CHAPTER_SUBTITLE_LENGTH}
      />
      <div className="subchapter-metadata-grid">
        <label>City<input value={details.city} onChange={(event) => onChange({ ...details, city: event.target.value })} placeholder="Add a city..." /></label>
        <label>Category<select value={details.category} onChange={(event) => onChange({ ...details, category: event.target.value })}><option value="">Not set</option>{CHAPTER_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
        <DateRangeSelect
          startDate={details.eventDate}
          endDate={details.endDate}
          onChange={(eventDate, endDate) =>
            onChange({
              ...details,
              eventDate,
              endDate,
              endDateCustomized: endDate !== eventDate,
            })
          }
        />
        <label>Visibility<select value={details.visibility} onChange={(event) => onChange({ ...details, visibility: event.target.value as ChapterDetails["visibility"] })}><option value="private">Private</option><option value="shareable">On Profile</option></select></label>
      </div>
      <div className="subchapter-form-actions">
        <button type="button" disabled={pending || !details.title.trim()} onClick={() => void onSubmit()}>{pending ? "Creating..." : "Create Subchapter"}</button>
        <button type="button" onClick={onCancel}>Cancel</button>
      </div>
    </div>
  );
}

function SubchapterEditor({
  targetChapterId,
  details,
  onChange,
  onSave,
  photos,
  uploads,
  failedUploads,
  sorting,
  sortStatus,
  onFiles,
  onSaveCaption,
  onSetCover,
  onDelete,
  onReorder,
  onSort,
  onRetryFailed,
  onRetryAllFailed,
  onDismissFailed,
  onClearFailed,
}: {
  targetChapterId: string;
  details: ChapterDetails;
  onChange: (details: ChapterDetails) => void;
  onSave: () => void;
  photos: BuilderPhoto[];
  uploads: UploadStatus[];
  failedUploads: FailedUpload[];
  sorting: boolean;
  sortStatus: string;
  onFiles: (files: File[], targetChapterId: string) => void;
  onSaveCaption: (photoId: string, caption: string) => Promise<void>;
  onSetCover: (photoId: string) => Promise<void>;
  onDelete: (photoId: string) => Promise<void>;
  onReorder: (photos: BuilderPhoto[]) => Promise<void>;
  onSort: () => void;
  onRetryFailed: (upload: FailedUpload) => void;
  onRetryAllFailed: (uploads: FailedUpload[]) => void;
  onDismissFailed: (id: string) => void;
  onClearFailed: () => void;
}) {
  return (
    <div className="active-subchapter-editor">
      <input
        className="instant-title-input subchapter-title-input"
        value={details.title}
        maxLength={MAX_CHAPTER_TITLE_LENGTH}
        onChange={(event) => onChange({ ...details, title: event.target.value })}
        onBlur={onSave}
        placeholder="Name this subchapter..."
      />
      <ChapterLengthCounter
        length={details.title.length}
        max={MAX_CHAPTER_TITLE_LENGTH}
      />
      <input
        className="instant-subtitle-input"
        value={details.subtitle}
        maxLength={MAX_CHAPTER_SUBTITLE_LENGTH}
        onChange={(event) => onChange({ ...details, subtitle: event.target.value })}
        onBlur={onSave}
        placeholder="Set the scene..."
      />
      <ChapterLengthCounter
        length={details.subtitle.length}
        max={MAX_CHAPTER_SUBTITLE_LENGTH}
      />
      <div className="subchapter-metadata-grid">
        <label>City<input value={details.city} onChange={(event) => onChange({ ...details, city: event.target.value })} onBlur={onSave} placeholder="Add a city..." /></label>
        <label>Category<select value={details.category} onChange={(event) => onChange({ ...details, category: event.target.value })} onBlur={onSave}><option value="">Not set</option>{CHAPTER_CATEGORIES.map((category) => <option key={category}>{category}</option>)}</select></label>
        <DateRangeSelect
          startDate={details.eventDate}
          endDate={details.endDate}
          onChange={(eventDate, endDate) =>
            onChange({
              ...details,
              eventDate,
              endDate,
              endDateCustomized: endDate !== eventDate,
            })
          }
          onComplete={onSave}
        />
        <label>Visibility<select value={details.visibility} onChange={(event) => onChange({ ...details, visibility: event.target.value as ChapterDetails["visibility"] })} onBlur={onSave}><option value="private">Private</option><option value="shareable">On Profile</option></select></label>
      </div>
      <PhotoDropzone
        targetChapterId={targetChapterId}
        targetTitle={details.title}
        photoCount={photos.length}
        uploads={uploads}
        onFiles={onFiles}
      />
      <FailedUploadsPanel
        uploads={failedUploads}
        onRetry={onRetryFailed}
        onRetryAll={onRetryAllFailed}
        onDismiss={onDismissFailed}
        onClear={onClearFailed}
      />
      <PhotoSortToolbar
        photoCount={photos.length}
        disabled={sorting}
        status={sortStatus}
        onSort={onSort}
      />
      <section className="builder-photo-grid" aria-label="Subchapter photos">
        {photos.length === 0 ? (
          <div className="builder-empty"><p>No photos in this subchapter yet.</p><span>Add a few photographs to begin arranging this subchapter.</span></div>
        ) : photos.map((photo, index) => (
          <PhotoManagerCard
            key={photo.id}
            photo={photo}
            index={index}
            total={photos.length}
            cover={photo.is_cover}
            reordering={false}
            dragging={false}
            onDragStart={() => {}}
            onDragEnd={() => {}}
            onDrop={() => {}}
            onSaveCaption={(caption) => onSaveCaption(photo.id, caption)}
            onMove={(direction) => {
              const target = index + (direction === "up" ? -1 : 1);
              if (target < 0 || target >= photos.length) return;
              const next = [...photos];
              [next[index], next[target]] = [next[target], next[index]];
              void onReorder(next);
            }}
            onSetCover={() => onSetCover(photo.id)}
            onDelete={() => onDelete(photo.id)}
          />
        ))}
      </section>
    </div>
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
    request.timeout = 120_000;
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
    request.onabort = () => reject(new DOMException("Upload aborted.", "AbortError"));
    request.ontimeout = () => reject(new Error("The upload connection timed out."));
    request.send(file);
  });
}

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeout: number,
) {
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } finally {
    window.clearTimeout(timeoutId);
  }
}

class UploadHttpError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "UploadHttpError";
  }
}

function uploadErrorMessage(error: unknown) {
  if (typeof navigator !== "undefined" && !navigator.onLine) {
    return "Connection interrupted. Tap Retry when back online.";
  }
  if (
    error instanceof UploadHttpError &&
    error.status >= 500
  ) {
    return `${error.message} Tap Retry when the server is ready.`;
  }
  if (error instanceof UploadHttpError) return error.message;
  if (
    error instanceof TypeError ||
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error &&
      /connection|timed out|failed to fetch|network/i.test(error.message))
  ) {
    return "Connection interrupted. Tap Retry when back online.";
  }
  return error instanceof Error ? error.message : "Upload failed. Tap Retry.";
}

async function hashFile(file: File) {
  if (!globalThis.crypto?.subtle) return null;
  try {
    const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
    return Array.from(new Uint8Array(digest), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
  } catch {
    return null;
  }
}

function normalizeFilename(filename: string) {
  return filename.trim().toLocaleLowerCase();
}

function createCopyFilename(filename: string, occupiedNames: Set<string>) {
  const extensionIndex = filename.lastIndexOf(".");
  const hasExtension =
    extensionIndex > 0 && extensionIndex < filename.length - 1;
  const base = hasExtension ? filename.slice(0, extensionIndex) : filename;
  const extension = hasExtension ? filename.slice(extensionIndex) : "";
  let suffix = 2;
  let candidate = `${base} (${suffix})${extension}`;
  while (occupiedNames.has(normalizeFilename(candidate))) {
    suffix += 1;
    candidate = `${base} (${suffix})${extension}`;
  }
  return candidate;
}

async function responseError(response: Response) {
  const payload = (await response.json().catch(() => null)) as { error?: string } | null;
  return payload?.error ?? `Request failed (${response.status}).`;
}

async function copyText(value: string) {
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied;
  }
}

function chapterDetailsEqual(left: ChapterDetails, right: ChapterDetails) {
  return (
    left.title === right.title &&
    left.subtitle === right.subtitle &&
    left.eventDate === right.eventDate &&
    left.endDate === right.endDate &&
    left.visibility === right.visibility &&
    left.allowDownloads === right.allowDownloads &&
    left.country === right.country &&
    left.city === right.city &&
    left.category === right.category
  );
}

function compareCompletedUploads(
  left: CompletedUpload,
  right: CompletedUpload,
) {
  const leftTime = left.takenAt ?? left.fallbackTakenAt ?? "";
  const rightTime = right.takenAt ?? right.fallbackTakenAt ?? "";
  return (
    leftTime.localeCompare(rightTime) ||
    left.originalName.localeCompare(right.originalName) ||
    left.selectionIndex - right.selectionIndex
  );
}

function compareStoredTakenTimes(left: BuilderPhoto, right: BuilderPhoto) {
  if (!left.taken_at && !right.taken_at) {
    return left.sort_order - right.sort_order;
  }
  if (!left.taken_at) return 1;
  if (!right.taken_at) return -1;
  return (
    left.taken_at.localeCompare(right.taken_at) ||
    left.sort_order - right.sort_order
  );
}

function ChapterLengthCounter({
  length,
  max,
}: {
  length: number;
  max: number;
}) {
  if (max - length > 15) return null;
  return (
    <span className="chapter-length-counter" aria-live="polite">
      {length} / {max}
    </span>
  );
}

function mergeChapterPhotos(
  current: BuilderPhoto[],
  incoming: BuilderPhoto[],
  targetChapterId: string,
) {
  const matchingCurrent = current.filter(
    (photo) => photo.chapter_id === targetChapterId,
  );
  const localPhotos = new Map(
    matchingCurrent.map((photo) => [photo.id, photo]),
  );
  const synced = incoming
    .filter((photo) => photo.chapter_id === targetChapterId)
    .map((photo) => {
      const existing = localPhotos.get(photo.id);
      return existing ? { ...photo, caption: existing.caption } : photo;
    });
  const syncedIds = new Set(synced.map((photo) => photo.id));
  return [...synced, ...matchingCurrent.filter((photo) => !syncedIds.has(photo.id))].sort(
    (left, right) =>
      left.sort_order - right.sort_order ||
      left.created_at.localeCompare(right.created_at),
  );
}
