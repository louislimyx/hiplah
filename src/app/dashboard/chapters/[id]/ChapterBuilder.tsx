"use client";

import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  formatDateRange,
  getLocalTodayDateString,
  normalizeCreationDateRange,
  normalizeDateRange,
} from "@/lib/dates";
import { convertHeicToJpeg, isHeicFile } from "@/lib/heic-client";
import { resolveChapterCover } from "@/lib/data/chapters";
import {
  MAX_CHAPTER_SUBTITLE_LENGTH,
  MAX_CHAPTER_TITLE_LENGTH,
  MAX_PHOTOS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
  type AccountQuotaUsage,
} from "@/lib/quotas";
import {
  formatVideoDuration,
  isVideoFile,
} from "@/lib/videoUploadRules";
import { CHAPTER_CATEGORIES, SUBCHAPTER_TAGS } from "@/lib/taxonomy";
import {
  computeChapterSyncDiff,
  type LinkedPlanDaySummary,
} from "@/lib/planSync";
import { formatVisibilityLabel } from "@/lib/visibility";
import CountryMultiSelect from "@/components/CountryMultiSelect";
import CountrySelect from "@/components/CountrySelect";
import {
  getChapterCountries,
  normalizeCountries,
  serializeCountriesLegacy,
} from "@/lib/countries";
import DateRangeSelect from "@/components/DateRangeSelect";
import BulkActionBar from "@/components/BulkActionBar";
import BulkDeleteConfirmModal from "@/components/BulkDeleteConfirmModal";
import UnifiedWorkspaceHeader from "@/components/UnifiedWorkspaceHeader";
import type { Database } from "@/types/database";
import type { ChapterVisibility } from "@/types/database";
import {
  loadDuplicateUploadModal,
  loadManageSubchaptersModal,
  loadShareQrModal,
  loadVideoUploadModal,
} from "@/lib/lazy-modals";
import type { Plan } from "@/lib/plan-types";
import type { DuplicateUploadCandidate } from "@/components/DuplicateUploadModal";
import type { VideoUploadCompletion } from "@/components/VideoUploadModal";
import PhotoDropzone, { type UploadStatus } from "./PhotoDropzone";
import FailedUploadsPanel, { type FailedUpload } from "./FailedUploadsPanel";

const ShareQrModal = dynamic(loadShareQrModal, { ssr: false });
const VideoUploadModal = dynamic(loadVideoUploadModal, { ssr: false });
const ManageSubchaptersModal = dynamic(loadManageSubchaptersModal, {
  ssr: false,
});
const DuplicateUploadModal = dynamic(loadDuplicateUploadModal, { ssr: false });

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type PhotoRow = Database["public"]["Tables"]["photos"]["Row"];

export type BuilderPhoto = Pick<
  PhotoRow,
  | "id"
  | "chapter_id"
  | "src"
  | "display_key"
  | "thumb_key"
  | "media_type"
  | "video_key"
  | "video_mime_type"
  | "video_duration_seconds"
  | "video_size_bytes"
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
> & { thumbUrl: string; displayUrl: string; videoUrl?: string };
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
  countries: string[];
  city: string;
  category: string;
  tag: string;
};

type ChapterTab = "photos" | "details";

type PendingChapterNav = {
  label: string;
  run: () => void;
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
  profileQuota,
  initialFavoriteCountries,
  initialLinkedTripPlan,
  initialLinkedPlanDays = [],
  initialLinkedFinanceTracker = null,
  initialLinkedVault = null,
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
  profileQuota?: AccountQuotaUsage | null;
  initialFavoriteCountries: string[];
  initialLinkedTripPlan: Plan | null;
  initialLinkedPlanDays?: LinkedPlanDaySummary[];
  initialLinkedFinanceTracker?: { id: string; title: string } | null;
  initialLinkedVault?: { id: string; title: string } | null;
  standaloneTripPlans: Plan[];
}) {
  const router = useRouter();
  const draftDateDefaultsApplied = useRef(false);
  const subchapterDateDefaultsApplied = useRef(false);
  const subchapterSyncPendingRef = useRef(false);
  const initialDetails = toChapterDetails(chapter);
  const [details, setDetails] = useState(initialDetails);
  const [savedDetails, setSavedDetails] = useState(initialDetails);
  const [activeTab, setActiveTab] = useState<ChapterTab>(
    draft ? "details" : "photos",
  );
  const [metadataStatus, setMetadataStatus] = useState<
    "idle" | "saving" | "saved"
  >("idle");
  const [detailsError, setDetailsError] = useState("");
  const [draggedPhotoId, setDraggedPhotoId] = useState<string | null>(null);
  const [subDraggedPhotoId, setSubDraggedPhotoId] = useState<string | null>(null);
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
  const [pendingVideoUpload, setPendingVideoUpload] = useState<{
    files: File[];
    targetChapterId: string;
    targetTitle: string;
  } | null>(null);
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
  const [bookLinkCopied, setBookLinkCopied] = useState(false);
  const [isDraft, setIsDraft] = useState(draft);
  const [subchapters, setSubchapters] = useState(initialSubchapters);
  const subchaptersRef = useRef(subchapters);
  const [selectedSubchapterId, setSelectedSubchapterId] = useState<string | null>(() => {
    if (
      initialSection &&
      initialSubchapters.some((subchapter) => subchapter.id === initialSection)
    ) {
      return initialSection;
    }
    if (initialSubchapters.length > 0 && photos.length === 0) {
      return initialSubchapters[0].id;
    }
    return null;
  });
  const selectedSubchapterIdRef = useRef(selectedSubchapterId);
  const [subDetailsExpanded, setSubDetailsExpanded] = useState(false);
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
  const [linkedPlanDays, setLinkedPlanDays] = useState<LinkedPlanDaySummary[]>(
    initialLinkedPlanDays,
  );
  const [planActionPending, setPlanActionPending] = useState(false);
  const [planActionError, setPlanActionError] = useState("");
  const [existingPlanId, setExistingPlanId] = useState("");
  const [syncingFromPlan, setSyncingFromPlan] = useState(false);
  const [syncFromPlanStatus, setSyncFromPlanStatus] = useState("");
  const [pendingNav, setPendingNav] = useState<PendingChapterNav | null>(null);
  const [savingAllDrafts, setSavingAllDrafts] = useState(false);
  const [photoSelectMode, setPhotoSelectMode] = useState(false);
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [lastSelectedPhotoId, setLastSelectedPhotoId] = useState<string | null>(
    null,
  );
  const [confirmPhotoDeleteOpen, setConfirmPhotoDeleteOpen] = useState(false);
  const [bulkDeletingPhotos, setBulkDeletingPhotos] = useState(false);
  const [bulkPhotoDeleteError, setBulkPhotoDeleteError] = useState("");
  const [manageSubchaptersOpen, setManageSubchaptersOpen] = useState(false);
  const [selectedSubchapterIds, setSelectedSubchapterIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [confirmSubDeleteOpen, setConfirmSubDeleteOpen] = useState(false);
  const [bulkDeletingSubchapters, setBulkDeletingSubchapters] = useState(false);
  const [bulkSubDeleteError, setBulkSubDeleteError] = useState("");
  const detailsDirty = !isDraft && !chapterDetailsEqual(details, savedDetails);
  const selectedSubchapter = subchapters.find(
    (subchapter) => subchapter.id === selectedSubchapterId,
  );
  const [subchapterDetails, setSubchapterDetails] = useState<ChapterDetails | null>(() => {
    const initialSub =
      (initialSection
        ? initialSubchapters.find((sub) => sub.id === initialSection)
        : null) ??
      (initialSubchapters.length > 0 && photos.length === 0
        ? initialSubchapters[0]
        : null);
    return initialSub ? toChapterDetails(initialSub) : null;
  });
  const savedSubchapterDetails = useMemo(
    () => (selectedSubchapter ? toChapterDetails(selectedSubchapter) : null),
    [selectedSubchapter],
  );
  const subchapterDirty = Boolean(
    selectedSubchapter &&
      subchapterDetails &&
      savedSubchapterDetails &&
      !chapterDetailsEqual(subchapterDetails, savedSubchapterDetails),
  );
  const hasUnsavedChanges = detailsDirty || subchapterDirty;
  const planDayBySubchapterId = useMemo(() => {
    const map = new Map<string, LinkedPlanDaySummary>();
    for (const day of linkedPlanDays) {
      if (day.linked_subchapter_id) {
        map.set(day.linked_subchapter_id, day);
      }
    }
    return map;
  }, [linkedPlanDays]);
  const syncDiff = useMemo(
    () =>
      computeChapterSyncDiff(
        {
          title: savedDetails.title,
          country: savedDetails.country || null,
          event_date: savedDetails.eventDate || null,
          end_date: savedDetails.endDate || null,
        },
        subchapters.map((sub) => ({
          id: sub.id,
          title: sub.title,
          event_date: sub.event_date,
          sort_order: sub.sort_order,
        })),
        linkedTripPlan,
        linkedPlanDays,
      ),
    [linkedPlanDays, linkedTripPlan, savedDetails, subchapters],
  );
  const totalPhotoCount =
    parentPhotos.length +
    subchapters.reduce((total, sub) => total + sub.photos.length, 0);
  const [newSubchapterDetails, setNewSubchapterDetails] = useState<ChapterDetails>({
    title: "",
    subtitle: "",
    eventDate: "",
    endDate: "",
    endDateCustomized: false,
    visibility: chapter.visibility === "profile" ? "shareable" : chapter.visibility,
    allowDownloads: chapter.allow_downloads,
    country: getChapterCountries(chapter).length === 1 ? getChapterCountries(chapter)[0] : "",
    countries: getChapterCountries(chapter).length === 1 ? getChapterCountries(chapter) : [],
    city: "",
    category: "",
    tag: "",
  });

  useEffect(() => {
    parentPhotosRef.current = parentPhotos;
  }, [parentPhotos]);

  useEffect(() => {
    subchaptersRef.current = subchapters;
  }, [subchapters]);

  useEffect(() => {
    selectedSubchapterIdRef.current = selectedSubchapterId;
  }, [selectedSubchapterId]);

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
      if (subchapterSyncPendingRef.current) {
        subchapterSyncPendingRef.current = false;
        const activeId = selectedSubchapterIdRef.current;
        if (activeId) {
          const refreshed = initialSubchapters.find((sub) => sub.id === activeId);
          if (refreshed) {
            setSubchapterDetails(toChapterDetails(refreshed));
          }
        }
      }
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

  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  useEffect(() => {
    if (!pendingNav) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !savingAllDrafts) setPendingNav(null);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [pendingNav, savingAllDrafts]);

  async function saveChapterDetails(
    nextDetails: ChapterDetails = details,
  ): Promise<boolean> {
    if (
      (!isDraft && chapterDetailsEqual(nextDetails, savedDetails)) ||
      metadataStatus === "saving"
    ) {
      return true;
    }
    if (!nextDetails.title.trim()) {
      setDetailsError("A chapter title is required.");
      setMetadataStatus("idle");
      return false;
    }
    const dateRange = normalizeDateRange(
      nextDetails.eventDate,
      nextDetails.endDate,
    );
    if (dateRange.error) {
      setDetailsError(dateRange.error);
      setMetadataStatus("idle");
      return false;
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
        setActiveTab("photos");
        return true;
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
      return true;
    } catch (error) {
      setMetadataStatus("idle");
      setDetailsError(
        error instanceof Error ? error.message : "Unable to save chapter details.",
      );
      return false;
    }
  }

  async function saveAllDirtyDrafts(): Promise<boolean> {
    if (!hasUnsavedChanges) return true;
    setSavingAllDrafts(true);
    try {
      if (detailsDirty) {
        const ok = await saveChapterDetails();
        if (!ok) return false;
      }
      if (subchapterDirty) {
        const ok = await saveSubchapterDetails();
        if (!ok) return false;
      }
      return true;
    } finally {
      setSavingAllDrafts(false);
    }
  }

  function discardDirtyDrafts() {
    setDetails(savedDetails);
    setDetailsError("");
    setMetadataStatus("idle");
    if (selectedSubchapter) {
      setSubchapterDetails(toChapterDetails(selectedSubchapter));
    }
    setSubchapterError("");
  }

  function guardNavigation(label: string, run: () => void) {
    if (!hasUnsavedChanges) {
      run();
      return;
    }
    setPendingNav({ label, run });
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
        plan?: Plan;
        days?: LinkedPlanDaySummary[];
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to sync from plan.");
      }
      if (payload.plan) {
        setLinkedTripPlan(payload.plan);
        const syncedCountries = normalizeCountries(payload.plan.country);
        const syncedMeta: ChapterDetails = {
          ...savedDetails,
          title: payload.plan.title,
          country: serializeCountriesLegacy(syncedCountries) ?? "",
          countries: syncedCountries,
          eventDate: payload.plan.start_date ?? savedDetails.eventDate,
          endDate:
            payload.plan.end_date ??
            payload.plan.start_date ??
            savedDetails.endDate,
        };
        setDetails(syncedMeta);
        setSavedDetails(syncedMeta);
      }
      if (payload.days) {
        setLinkedPlanDays(payload.days);
      }
      const changed =
        (payload.updatedSubchapters ?? 0) + (payload.createdSubchapters ?? 0);
      setSyncFromPlanStatus(
        changed > 0
          ? `Synced from plan: ${payload.updatedSubchapters ?? 0} updated, ${payload.createdSubchapters ?? 0} created.`
          : "Chapter is up to date with your plan.",
      );
      subchapterSyncPendingRef.current = !subchapterDirty;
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
    const boundedFiles = eligibleFiles.slice(0, remainingSlots);
    if (boundedFiles.length === 0) return;
    if (boundedFiles.length < eligibleFiles.length) {
      setActionError(
        `Only ${remainingSlots} ${remainingSlots === 1 ? "item can" : "items can"} be added to this chapter.`,
      );
    } else {
      setActionError("");
    }

    const videoFiles = boundedFiles.filter((file) => isVideoFile(file));
    const imageFiles = boundedFiles.filter((file) => !isVideoFile(file));

    if (videoFiles.length > 0) {
      setPendingVideoUpload({
        files: videoFiles,
        targetChapterId: resolvedTargetChapterId,
        targetTitle: isParentTarget
          ? details.title.trim() || chapter.title
          : targetSubchapter?.title || "Subchapter",
      });
    }
    if (imageFiles.length === 0) return;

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
          country: newSubchapterDetails.country || null,
          countries: newSubchapterDetails.country
            ? [newSubchapterDetails.country]
            : [],
          city: newSubchapterDetails.city,
          category: newSubchapterDetails.category,
          tag: newSubchapterDetails.tag || null,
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
        country: details.countries.length === 1 ? details.countries[0] : "",
        countries: details.countries.length === 1 ? details.countries : [],
        city: "",
        category: "",
        tag: "",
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

  function selectMainSection() {
    if (!selectedSubchapterId && !isCreatingSubchapter) return;
    guardNavigation("Main Photos", () => {
      exitPhotoSelectMode();
      setSelectedSubchapterId(null);
      setSubchapterDetails(null);
      setIsCreatingSubchapter(false);
      setSubDetailsExpanded(false);
      setConfirmingSubchapterDelete(false);
      setSubchapterError("");
    });
  }

  function selectSubchapter(subchapter: BuilderSubchapter) {
    if (selectedSubchapterId === subchapter.id && !isCreatingSubchapter) return;
    guardNavigation(subchapter.title, () => {
      exitPhotoSelectMode();
      setSelectedSubchapterId(subchapter.id);
      setSubchapterDetails(toChapterDetails(subchapter));
      setIsCreatingSubchapter(false);
      setSubDetailsExpanded(false);
      setConfirmingSubchapterDelete(false);
      setSubchapterError("");
    });
  }

  function startCreatingSubchapter() {
    if (isCreatingSubchapter) return;
    guardNavigation("creating a subchapter", () => {
      exitPhotoSelectMode();
      setIsCreatingSubchapter(true);
      setSubDetailsExpanded(false);
      setConfirmingSubchapterDelete(false);
      setSubchapterError("");
    });
  }

  function selectTab(nextTab: ChapterTab) {
    if (nextTab === activeTab) return;
    guardNavigation(
      nextTab === "details" ? "Details & Sharing" : "Photos",
      () => {
        exitPhotoSelectMode();
        setActiveTab(nextTab);
      },
    );
  }

  function exitPhotoSelectMode() {
    setPhotoSelectMode(false);
    setSelectedPhotoIds(new Set());
    setLastSelectedPhotoId(null);
    setConfirmPhotoDeleteOpen(false);
    setBulkPhotoDeleteError("");
  }

  function enterPhotoSelectMode() {
    guardNavigation("selecting photos", () => {
      setPhotoSelectMode(true);
      setSelectedPhotoIds(new Set());
      setLastSelectedPhotoId(null);
      setBulkPhotoDeleteError("");
    });
  }

  function togglePhotoSelection(photoId: string, shiftKey: boolean) {
    const activePhotos = selectedSubchapter
      ? selectedSubchapter.photos
      : parentPhotos;
    setSelectedPhotoIds((current) => {
      const next = new Set(current);
      if (shiftKey && lastSelectedPhotoId) {
        const start = activePhotos.findIndex(
          (photo) => photo.id === lastSelectedPhotoId,
        );
        const end = activePhotos.findIndex((photo) => photo.id === photoId);
        if (start >= 0 && end >= 0) {
          const [low, high] = start < end ? [start, end] : [end, start];
          for (let i = low; i <= high; i += 1) {
            next.add(activePhotos[i].id);
          }
          return next;
        }
      }
      if (next.has(photoId)) next.delete(photoId);
      else next.add(photoId);
      return next;
    });
    setLastSelectedPhotoId(photoId);
  }

  async function confirmBulkDeletePhotos() {
    if (bulkDeletingPhotos || selectedPhotoIds.size === 0) return;
    const targetChapterId = selectedSubchapter ? selectedSubchapter.id : chapterId;
    const isParentTarget = !selectedSubchapter;
    setBulkDeletingPhotos(true);
    setBulkPhotoDeleteError("");
    try {
      const response = await fetch("/api/photos/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          chapterId: targetChapterId,
          photoIds: [...selectedPhotoIds],
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        deletedIds?: string[];
        newCoverPhotoId?: string | null;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to delete selected photos.");
      }
      const deletedSet = new Set(payload.deletedIds ?? [...selectedPhotoIds]);
      if (isParentTarget) {
        const remaining = parentPhotosRef.current
          .filter((photo) => !deletedSet.has(photo.id))
          .map((photo) =>
            payload.newCoverPhotoId !== undefined
              ? { ...photo, is_cover: photo.id === payload.newCoverPhotoId }
              : photo,
          );
        parentPhotosRef.current = remaining;
        setParentPhotos(remaining);
        setOrderedPhotos(remaining);
        if (payload.newCoverPhotoId !== undefined) {
          setCoverPhotoId(payload.newCoverPhotoId);
        } else if (coverPhotoId && deletedSet.has(coverPhotoId)) {
          setCoverPhotoId(remaining[0]?.id ?? null);
        }
      } else if (selectedSubchapter) {
        const nextSubchapters = subchaptersRef.current.map((subchapter) => {
          if (subchapter.id !== selectedSubchapter.id) return subchapter;
          const remaining = subchapter.photos
            .filter((photo) => !deletedSet.has(photo.id))
            .map((photo) =>
              payload.newCoverPhotoId !== undefined
                ? { ...photo, is_cover: photo.id === payload.newCoverPhotoId }
                : photo,
            );
          return {
            ...subchapter,
            photos: remaining,
            photoCount: remaining.length,
          };
        });
        subchaptersRef.current = nextSubchapters;
        setSubchapters(nextSubchapters);
      }
      exitPhotoSelectMode();
      router.refresh();
    } catch (error) {
      setBulkPhotoDeleteError(
        error instanceof Error
          ? error.message
          : "Unable to delete selected photos.",
      );
    } finally {
      setBulkDeletingPhotos(false);
    }
  }

  function openManageSubchapters() {
    guardNavigation("managing subchapters", () => {
      exitPhotoSelectMode();
      setSelectedSubchapterIds(new Set());
      setBulkSubDeleteError("");
      setManageSubchaptersOpen(true);
    });
  }

  function closeManageSubchapters() {
    setManageSubchaptersOpen(false);
    setSelectedSubchapterIds(new Set());
    setConfirmSubDeleteOpen(false);
    setBulkSubDeleteError("");
  }

  function toggleManageSubchapter(subchapterId: string) {
    setSelectedSubchapterIds((current) => {
      const next = new Set(current);
      if (next.has(subchapterId)) next.delete(subchapterId);
      else next.add(subchapterId);
      return next;
    });
  }

  async function confirmBulkDeleteSubchapters() {
    if (bulkDeletingSubchapters || selectedSubchapterIds.size === 0) return;
    setBulkDeletingSubchapters(true);
    setBulkSubDeleteError("");
    try {
      const response = await fetch("/api/chapters/bulk-delete", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chapterIds: [...selectedSubchapterIds] }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        error?: string;
        deletedIds?: string[];
      };
      if (!response.ok) {
        throw new Error(
          payload.error ?? "Unable to delete selected subchapters.",
        );
      }
      const deletedSet = new Set(
        payload.deletedIds ?? [...selectedSubchapterIds],
      );
      const remaining = subchaptersRef.current.filter(
        (subchapter) => !deletedSet.has(subchapter.id),
      );
      subchaptersRef.current = remaining;
      setSubchapters(remaining);
      setLinkedPlanDays((current) =>
        current.map((day) =>
          day.linked_subchapter_id && deletedSet.has(day.linked_subchapter_id)
            ? { ...day, linked_subchapter_id: null }
            : day,
        ),
      );
      for (const id of deletedSet) {
        clearFailedUploads(id);
      }
      setSubchapterUploads((current) => {
        const next = { ...current };
        for (const id of deletedSet) delete next[id];
        return next;
      });
      if (selectedSubchapterId && deletedSet.has(selectedSubchapterId)) {
        setSelectedSubchapterId(null);
        setSubchapterDetails(null);
        setSubDetailsExpanded(false);
        setConfirmingSubchapterDelete(false);
      }
      closeManageSubchapters();
      router.refresh();
    } catch (error) {
      setBulkSubDeleteError(
        error instanceof Error
          ? error.message
          : "Unable to delete selected subchapters.",
      );
    } finally {
      setBulkDeletingSubchapters(false);
    }
  }

  async function deleteSelectedSubchapter() {
    if (!selectedSubchapter) return;
    setSubchapterError("");
    try {
      const response = await fetch(
        `/api/dashboard/chapters/${selectedSubchapter.id}`,
        { method: "DELETE" },
      );
      if (!response.ok) throw new Error(await responseError(response));
      const remaining = subchapters.filter(
        (item) => item.id !== selectedSubchapter.id,
      );
      const next = remaining[0] ?? null;
      setSubchapters(remaining);
      setSelectedSubchapterId(next?.id ?? null);
      setSubchapterDetails(next ? toChapterDetails(next) : null);
      setSubDetailsExpanded(false);
      setConfirmingSubchapterDelete(false);
    } catch (error) {
      setSubchapterError(
        error instanceof Error ? error.message : "Unable to delete subchapter.",
      );
      setConfirmingSubchapterDelete(false);
    }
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

  async function saveSubchapterDetails(): Promise<boolean> {
    if (!selectedSubchapter || !subchapterDetails) return true;
    if (!subchapterDetails.title.trim()) {
      setSubchapterError("A subchapter title is required.");
      return false;
    }
    const dateRange = normalizeDateRange(
      subchapterDetails.eventDate,
      subchapterDetails.endDate,
    );
    if (dateRange.error) {
      setSubchapterError(dateRange.error);
      return false;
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
            country: subchapterDetails.country || null,
            countries: subchapterDetails.country
              ? [subchapterDetails.country]
              : [],
            tag: subchapterDetails.tag || null,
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
      setMetadataStatus("saved");
      return true;
    } catch (error) {
      setSubchapterError(
        error instanceof Error ? error.message : "Unable to save subchapter.",
      );
      return false;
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

  function dropSubchapterPhoto(targetPhotoId: string) {
    if (!selectedSubchapter || !subDraggedPhotoId || subDraggedPhotoId === targetPhotoId) {
      return;
    }
    const fromIndex = selectedSubchapter.photos.findIndex(
      (photo) => photo.id === subDraggedPhotoId,
    );
    const toIndex = selectedSubchapter.photos.findIndex(
      (photo) => photo.id === targetPhotoId,
    );
    if (fromIndex < 0 || toIndex < 0) return;
    const next = [...selectedSubchapter.photos];
    const [moved] = next.splice(fromIndex, 1);
    next.splice(toIndex, 0, moved);
    setSubDraggedPhotoId(null);
    void reorderSubchapterPhotos(next);
  }

  const activeSubchapterIndex = selectedSubchapter
    ? subchapters.findIndex((sub) => sub.id === selectedSubchapter.id)
    : -1;
  const activeLinkedPlanDay = selectedSubchapter
    ? planDayBySubchapterId.get(selectedSubchapter.id) ?? null
    : null;
  const activeSectionPhotos = selectedSubchapter
    ? selectedSubchapter.photos
    : parentPhotos;
  const activeSectionTitle = selectedSubchapter
    ? subchapterDetails?.title.trim() || selectedSubchapter.title
    : details.title.trim() || "Main Photos";
  const selectedSubchaptersForDelete = subchapters.filter((subchapter) =>
    selectedSubchapterIds.has(subchapter.id),
  );
  const selectedSubchapterPhotoTotal = selectedSubchaptersForDelete.reduce(
    (sum, subchapter) => sum + subchapter.photos.length,
    0,
  );
  const unsavedLabel =
    detailsDirty && subchapterDirty
      ? "Unsaved chapter and subchapter edits"
      : subchapterDirty && selectedSubchapter
        ? `Unsaved edits on ${selectedSubchapter.title}`
        : "Unsaved chapter details";

  return (
    <main
      className={`builder-shell ${
        hasUnsavedChanges || photoSelectMode ? "plan-shell-has-savebar" : ""
      }`}
    >
      <UnifiedWorkspaceHeader
        activeModule="chapter"
        title={details.title.trim() || (isDraft ? "New Chapter" : chapter.title)}
        country={details.country || null}
        startDate={details.eventDate || null}
        endDate={details.endDate || null}
        category={details.category || null}
        links={{
          chapterId: isDraft ? null : chapterId,
          planId: !isDraft ? (linkedTripPlan?.id ?? null) : null,
          vaultId: !isDraft ? (initialLinkedVault?.id ?? null) : null,
          trackerId: !isDraft ? (initialLinkedFinanceTracker?.id ?? null) : null,
        }}
        backHref={
          parent
            ? `/dashboard/chapters/${parent.id}`
            : !isDraft
              ? `/dashboard/chapters/${chapterId}`
              : "/dashboard"
        }
        backLabel={parent ? parent.title : !isDraft ? "View" : "Home"}
        ownerDisplayName={profileDisplayName}
        profileDisplayName={profileDisplayName}
        profileUsername={profileUsername}
        profileAvatarUrl={profileAvatarUrl}
        profileEmail={profileEmail}
        profileQuota={profileQuota}
        onNavigate={guardNavigation}
        hideTabs={isDraft || Boolean(chapter.parent_chapter_id)}
        extraActions={
          !isDraft ? (
            <>
              <span
                className={`unified-ws-inline-status ${hasUnsavedChanges ? "is-unsaved" : ""}`}
                role="status"
                aria-live="polite"
              >
                {savingAllDrafts || metadataStatus === "saving"
                  ? "Saving..."
                  : hasUnsavedChanges
                    ? "Unsaved"
                    : "Saved"}
                {linkedTripPlan && !chapter.parent_chapter_id && !syncDiff.needsSync
                  ? " · In sync"
                  : ""}
              </span>
              {linkedTripPlan &&
                !chapter.parent_chapter_id &&
                syncDiff.needsSync && (
                  <button
                    type="button"
                    className="unified-ws-inline-sync-btn"
                    disabled={syncingFromPlan}
                    title={syncDiff.summary}
                    onClick={() => void syncFromLinkedPlan()}
                  >
                    {syncingFromPlan ? "Syncing..." : "Sync needed"}
                  </button>
                )}
            </>
          ) : undefined
        }
      />

      <nav className="plan-workspace-tabs" aria-label="Chapter editor sections">
        <div className="plan-workspace-tab-list" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "photos"}
            className={activeTab === "photos" ? "is-active" : ""}
            onClick={() => selectTab("photos")}
          >
            Photos
            <small>{totalPhotoCount}</small>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "details"}
            className={activeTab === "details" ? "is-active" : ""}
            onClick={() => selectTab("details")}
          >
            Details
            {(detailsDirty || syncDiff.needsSync) && (
              <i className="plan-tab-dot" aria-hidden="true" />
            )}
          </button>
        </div>
      </nav>

      {syncFromPlanStatus && (
        <p className="plan-sync-status plan-workspace-sync-banner" role="status">
          {syncFromPlanStatus}
        </p>
      )}
      {detailsError && (
        <p className="chapter-details-error" role="alert">
          {detailsError}
        </p>
      )}
      {subchapterError && (
        <p className="chapter-details-error" role="alert">
          {subchapterError}
        </p>
      )}

      {activeTab === "photos" && (
        <section className="chapter-photos-tab" aria-label="Chapter photos and subchapters">
          {!chapter.parent_chapter_id && (
            <div className="chapter-subchapters-header">
              <span className="chapter-subchapters-label">
                Subchapters <InfoTooltip align="left" />
              </span>
              <span className="chapter-subchapters-count">
                {subchapters.length}{" "}
                {subchapters.length === 1 ? "subchapter" : "subchapters"}
              </span>
              {subchapters.length > 0 && (
                <button
                  type="button"
                  className="bulk-select-utility-btn"
                  onClick={openManageSubchapters}
                >
                  Manage
                </button>
              )}
            </div>
          )}
          <nav className="chapter-section-switcher" aria-label="Chapter sections">
            <button
              type="button"
              className={!selectedSubchapterId && !isCreatingSubchapter ? "is-active" : ""}
              aria-current={!selectedSubchapterId && !isCreatingSubchapter ? "page" : undefined}
              onClick={selectMainSection}
            >
              <strong>Main</strong>
              <span>{parentPhotos.length}</span>
            </button>
            {!chapter.parent_chapter_id &&
              subchapters.map((subchapter) => {
                const linkedDay = planDayBySubchapterId.get(subchapter.id);
                const isActive =
                  selectedSubchapterId === subchapter.id && !isCreatingSubchapter;
                return (
                  <button
                    type="button"
                    key={subchapter.id}
                    className={isActive ? "is-active" : ""}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => selectSubchapter(subchapter)}
                  >
                    <strong>
                      {linkedDay ? `D${linkedDay.day_number} · ` : ""}
                      {subchapter.title}
                    </strong>
                    <span>{subchapter.photoCount}</span>
                  </button>
                );
              })}
            {!chapter.parent_chapter_id && (
              <button
                type="button"
                className={`chapter-add-section-pill ${isCreatingSubchapter ? "is-active" : ""}`}
                onClick={startCreatingSubchapter}
              >
                + Subchapter
              </button>
            )}
          </nav>

          {isCreatingSubchapter ? (
            <EditorialSubchapterForm
              details={newSubchapterDetails}
              onChange={setNewSubchapterDetails}
              initialFavoriteCountries={initialFavoriteCountries}
              parentCountries={details.countries}
              pending={subchapterPending}
              onSubmit={createSubchapter}
              onCancel={() => setIsCreatingSubchapter(false)}
            />
          ) : selectedSubchapter && subchapterDetails ? (
            <div className="chapter-active-section">
              <div className="chapter-section-bar">
                <div className="chapter-section-bar-copy">
                  <div className="chapter-section-kicker-row">
                    <p className="chapter-kicker">
                      {activeLinkedPlanDay
                        ? `PLAN DAY ${activeLinkedPlanDay.day_number} · SUBCHAPTER`
                        : "SUBCHAPTER"}
                    </p>
                    {subchapterDetails.tag && (
                      <span className="subchapter-tag-pill">
                        {subchapterDetails.tag}
                      </span>
                    )}
                  </div>
                  <h2>{subchapterDetails.title.trim() || selectedSubchapter.title}</h2>
                  <span>
                    {[
                      subchapterDetails.city || null,
                      subchapterDetails.category || null,
                      formatDateRange(
                        subchapterDetails.eventDate,
                        subchapterDetails.endDate,
                        "",
                      ),
                      `${selectedSubchapter.photos.length} / ${MAX_PHOTOS_PER_CHAPTER} photos`,
                      formatVisibilityLabel(subchapterDetails.visibility),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </span>
                </div>
                <div className="chapter-section-bar-actions">
                  {linkedTripPlan && activeLinkedPlanDay && (
                    <button
                      type="button"
                      className="plan-linked-pill is-pending"
                      onClick={() =>
                        guardNavigation(`Plan Day ${activeLinkedPlanDay.day_number}`, () =>
                          router.push(
                            `/dashboard/plans/${linkedTripPlan.id}?day=${activeLinkedPlanDay.id}`,
                          ),
                        )
                      }
                    >
                      Plan Day {activeLinkedPlanDay.day_number} ↗
                    </button>
                  )}
                  <button
                    type="button"
                    className="plan-stay-toggle-button"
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
                  <button
                    type="button"
                    className="plan-stay-toggle-button"
                    aria-expanded={subDetailsExpanded}
                    onClick={() => setSubDetailsExpanded((current) => !current)}
                  >
                    {subDetailsExpanded ? "Done" : "Edit details"}
                    <svg
                      className={subDetailsExpanded ? "is-expanded" : ""}
                      viewBox="0 0 16 16"
                      aria-hidden="true"
                    >
                      <path d="m4 6 4 4 4-4" />
                    </svg>
                  </button>
                </div>
              </div>

              {subDetailsExpanded && (
                <section className="chapter-subdetails-panel" aria-label="Subchapter details">
                  <SubchapterDetailsForm
                    details={subchapterDetails}
                    onChange={setSubchapterDetails}
                    initialFavoriteCountries={initialFavoriteCountries}
                    parentCountries={details.countries}
                  />
                  <div className="chapter-subdetails-footer">
                    <div className="chapter-subdetails-reorder">
                      <button
                        type="button"
                        disabled={activeSubchapterIndex <= 0}
                        onClick={() =>
                          void moveSubchapter(selectedSubchapter.id, "up")
                        }
                      >
                        ← Move earlier
                      </button>
                      <button
                        type="button"
                        disabled={
                          activeSubchapterIndex < 0 ||
                          activeSubchapterIndex >= subchapters.length - 1
                        }
                        onClick={() =>
                          void moveSubchapter(selectedSubchapter.id, "down")
                        }
                      >
                        Move later →
                      </button>
                    </div>
                    {!confirmingSubchapterDelete ? (
                      <button
                        type="button"
                        className="plan-danger-button"
                        onClick={() => setConfirmingSubchapterDelete(true)}
                      >
                        Delete Subchapter
                      </button>
                    ) : (
                      <div className="plan-inline-confirm plan-inline-confirm-danger">
                        <span>
                          Delete {selectedSubchapter.title} and all{" "}
                          {selectedSubchapter.photos.length}{" "}
                          {selectedSubchapter.photos.length === 1 ? "photo" : "photos"}?
                        </span>
                        <div className="plan-inline-confirm-actions">
                          <button
                            type="button"
                            className="plan-confirm-delete-btn"
                            onClick={() => void deleteSelectedSubchapter()}
                          >
                            Delete Subchapter
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmingSubchapterDelete(false)}
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </section>
              )}

              <SubchapterPhotoWorkspace
                targetChapterId={selectedSubchapter.id}
                title={subchapterDetails.title.trim() || selectedSubchapter.title}
                photos={selectedSubchapter.photos}
                uploads={subchapterUploads[selectedSubchapter.id] ?? []}
                failedUploads={failedUploads.filter(
                  (upload) => upload.targetChapterId === selectedSubchapter.id,
                )}
                sorting={
                  sortingPhotos ||
                  (subchapterUploads[selectedSubchapter.id]?.length ?? 0) > 0
                }
                sortStatus={photoSortStatus}
                draggedPhotoId={subDraggedPhotoId}
                selectMode={photoSelectMode}
                selectedPhotoIds={selectedPhotoIds}
                onToggleSelectMode={() =>
                  photoSelectMode ? exitPhotoSelectMode() : enterPhotoSelectMode()
                }
                onTogglePhotoSelect={togglePhotoSelection}
                onDragPhoto={setSubDraggedPhotoId}
                onDropPhoto={dropSubchapterPhoto}
                onFiles={addFiles}
                onSaveCaption={(photoId, caption) =>
                  mutateSubchapterPhoto("caption", photoId, caption)
                }
                onSetCover={(photoId) => mutateSubchapterPhoto("cover", photoId)}
                onDelete={(photoId) => mutateSubchapterPhoto("delete", photoId)}
                onReorder={reorderSubchapterPhotos}
                onSort={() => void sortPhotosByTakenTime("subchapter")}
                onRetryFailed={(upload) => void retryFailedUploads([upload])}
                onRetryAllFailed={(items) => void retryFailedUploads(items)}
                onDismissFailed={dismissFailedUpload}
                onClearFailed={() => clearFailedUploads(selectedSubchapter.id)}
              />
            </div>
          ) : (
            <div className="chapter-active-section">
              <div className="chapter-section-bar">
                <div className="chapter-section-bar-copy">
                  <p className="chapter-kicker">MAIN CHAPTER</p>
                  <h2>
                    Main Photos <InfoTooltip align="left" />
                  </h2>
                  <span>
                    {parentPhotos.length} / {MAX_PHOTOS_PER_CHAPTER} photos
                  </span>
                </div>
              </div>
              <ParentPhotoWorkspace
                targetChapterId={chapterId}
                title={details.title || "your chapter"}
                photos={parentPhotos}
                uploads={parentUploads}
                failedUploads={failedUploads.filter(
                  (upload) => upload.targetChapterId === chapterId,
                )}
                compact={false}
                actionError={actionError}
                coverPhotoId={coverPhotoId}
                reordering={reordering}
                sorting={sortingPhotos || parentUploads.length > 0}
                sortStatus={photoSortStatus}
                draggedPhotoId={draggedPhotoId}
                selectMode={photoSelectMode}
                selectedPhotoIds={selectedPhotoIds}
                onToggleSelectMode={() =>
                  photoSelectMode ? exitPhotoSelectMode() : enterPhotoSelectMode()
                }
                onTogglePhotoSelect={togglePhotoSelection}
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
            </div>
          )}
        </section>
      )}

      {activeTab === "details" && (
        <div className="plan-settings-stack">
          <section className="plan-settings-card" aria-labelledby="chapter-details-heading">
            <div className="plan-settings-card-head">
              <p className="plan-kicker">CHAPTER DETAILS</p>
              <h2 id="chapter-details-heading">Title, scene, and dates</h2>
            </div>
            <label className="plan-field">
              <span>Chapter title</span>
              <input
                type="text"
                value={details.title}
                maxLength={MAX_CHAPTER_TITLE_LENGTH}
                onChange={(event) => {
                  setDetails((current) => ({ ...current, title: event.target.value }));
                  setMetadataStatus("idle");
                }}
                placeholder="Name this chapter..."
                autoFocus={isDraft}
              />
              <ChapterLengthCounter
                length={details.title.length}
                max={MAX_CHAPTER_TITLE_LENGTH}
              />
            </label>
            <label className="plan-field">
              <span>Subtitle</span>
              <input
                type="text"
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
            </label>
            <div className="chapter-settings-meta-grid">
              <CountryMultiSelect
                value={details.countries}
                initialFavoriteCountries={initialFavoriteCountries}
                onChange={(countries) => {
                  setDetails((current) => ({
                    ...current,
                    countries,
                    country: serializeCountriesLegacy(countries) ?? "",
                  }));
                  setMetadataStatus("idle");
                }}
              />
              <label className="plan-field plan-visibility-select">
                <span>Category</span>
                <select
                  value={details.category}
                  onChange={(event) => {
                    setDetails((current) => ({
                      ...current,
                      category: event.target.value,
                    }));
                    setMetadataStatus("idle");
                  }}
                >
                  <option value="">Not set</option>
                  {CHAPTER_CATEGORIES.map((category) => (
                    <option value={category} key={category}>
                      {category}
                    </option>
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
            </div>
            {isDraft && (
              <div className="chapter-draft-create-row">
                <button
                  type="button"
                  className="plan-primary-button"
                  disabled={metadataStatus === "saving"}
                  onClick={() => void saveChapterDetails()}
                >
                  {metadataStatus === "saving" ? "Creating..." : "Create Chapter"}
                </button>
              </div>
            )}
          </section>

          <section className="plan-settings-card" aria-labelledby="chapter-sharing-heading">
            <div className="plan-settings-card-head">
              <p className="plan-kicker">SHARING &amp; DOWNLOADS</p>
              <h2 id="chapter-sharing-heading">Visibility and access</h2>
            </div>
            <div className="plan-settings-meta-grid">
              <label className="plan-field plan-visibility-select">
                <span>Visibility</span>
                <select
                  value={details.visibility}
                  onChange={(event) => {
                    setDetails((current) => ({
                      ...current,
                      visibility: event.target.value as ChapterDetails["visibility"],
                    }));
                    setMetadataStatus("idle");
                  }}
                >
                  <option value="private">Private</option>
                  <option value="shareable">Link-only</option>
                  <option value="profile">On Profile</option>
                </select>
              </label>
              <label className="plan-field plan-visibility-select">
                <span>Downloads</span>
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
            </div>
            {details.visibility === "profile" && !profileUsername && (
              <p className="chapter-profile-visibility-note">
                Set a username in{" "}
                <Link href="/dashboard/profile">Profile Settings</Link> so this
                chapter appears on your profile.
              </p>
            )}
            {!isDraft && (
              <div className="chapter-share-card-row">
                <button
                  type="button"
                  className="plan-quiet-button"
                  onMouseEnter={() => void loadShareQrModal()}
                  onFocus={() => void loadShareQrModal()}
                  onClick={() =>
                    void copyAndOpenQr(
                      `${window.location.origin}/c/${chapterShareToken}`,
                      details.title.trim() || chapter.title,
                    )
                  }
                >
                  Copy Link &amp; QR Card
                </button>
                <button
                  type="button"
                  className="plan-quiet-button"
                  onClick={async () => {
                    const ok = await copyText(
                      `${window.location.origin}/c/${chapterShareToken}?view=book`,
                    );
                    if (ok) {
                      setBookLinkCopied(true);
                      window.setTimeout(() => setBookLinkCopied(false), 2000);
                    }
                  }}
                >
                  {bookLinkCopied ? "Book link copied" : "Copy Book link"}
                </button>
              </div>
            )}
          </section>

          {!isDraft && !chapter.parent_chapter_id && (
            <section className="plan-settings-card" aria-labelledby="chapter-plan-heading">
              <div className="plan-settings-card-head">
                <p className="plan-kicker">HIPLAH PLAN</p>
                <h2 id="chapter-plan-heading">Connected itinerary</h2>
              </div>
              {linkedTripPlan ? (
                <div className="plan-linked-chapter-panel">
                  <div className="plan-linked-chapter-row">
                    <div>
                      <span className="plan-link-label">Linked Plan</span>
                      <strong>
                        {linkedTripPlan.title} ({linkedPlanDays.length}{" "}
                        {linkedPlanDays.length === 1 ? "day" : "days"})
                      </strong>
                      <p className="plan-sync-diff-copy">{syncDiff.summary}</p>
                    </div>
                    <div className="plan-link-actions">
                      <Link href={`/dashboard/plans/${linkedTripPlan.id}`}>
                        Open Plan
                      </Link>
                      <button
                        type="button"
                        className="plan-sync-button"
                        disabled={syncingFromPlan}
                        onClick={() => void syncFromLinkedPlan()}
                      >
                        {syncingFromPlan ? "Syncing..." : "Sync from Plan"}
                      </button>
                    </div>
                  </div>
                </div>
              ) : (
                <div className="plan-standalone-chapter-panel">
                  <p>
                    No plan linked yet. Create a plan using this chapter&apos;s
                    title, country, and dates, or connect an existing standalone
                    plan.
                  </p>
                  <div className="plan-link-actions">
                    <button
                      type="button"
                      className="plan-primary-button"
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
                      {planActionPending ? "Working..." : "Create Linked Plan"}
                    </button>
                  </div>
                  {standaloneTripPlans.length > 0 && (
                    <div className="chapter-link-existing-plan">
                      <label className="plan-field plan-visibility-select">
                        <span>Or link an existing standalone plan</span>
                        <select
                          value={existingPlanId}
                          onChange={(event) => setExistingPlanId(event.target.value)}
                        >
                          <option value="">Choose a standalone plan</option>
                          {standaloneTripPlans.map((plan) => (
                            <option value={plan.id} key={plan.id}>
                              {plan.title}
                            </option>
                          ))}
                        </select>
                      </label>
                      <button
                        type="button"
                        className="plan-quiet-button"
                        disabled={!existingPlanId || planActionPending}
                        onClick={() =>
                          void createOrLinkPlan(
                            { chapterId: chapter.id },
                            existingPlanId,
                          )
                        }
                      >
                        Link Plan
                      </button>
                    </div>
                  )}
                  {planActionError && (
                    <p className="chapter-details-error">{planActionError}</p>
                  )}
                </div>
              )}
              <div className="plan-linked-chapter-panel finance-cross-link-panel">
                <div className="plan-linked-chapter-row">
                  <div>
                    <span className="plan-link-label">hiplah Finance</span>
                    <strong>
                      {initialLinkedFinanceTracker
                        ? initialLinkedFinanceTracker.title
                        : "No expense tracker linked"}
                    </strong>
                  </div>
                  <div className="plan-link-actions">
                    {initialLinkedFinanceTracker ? (
                      <Link
                        href={`/dashboard/finance/${initialLinkedFinanceTracker.id}`}
                      >
                        Open Finance ↗
                      </Link>
                    ) : (
                      <Link href={`/dashboard/finance?linkChapter=${chapter.id}`}>
                        + Create Expense Tracker
                      </Link>
                    )}
                  </div>
                </div>
                <div
                  className="plan-linked-chapter-row"
                  style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid var(--line)" }}
                >
                  <div>
                    <span className="plan-link-label">hiplah Vault</span>
                    <strong>
                      {initialLinkedVault
                        ? initialLinkedVault.title
                        : "No booking vault linked"}
                    </strong>
                  </div>
                  <div className="plan-link-actions">
                    {initialLinkedVault ? (
                      <Link href={`/dashboard/vault/${initialLinkedVault.id}`}>
                        Open Vault ↗
                      </Link>
                    ) : (
                      <Link href={`/dashboard/vault?linkChapter=${chapter.id}`}>
                        + Create Vault
                      </Link>
                    )}
                  </div>
                </div>
              </div>
            </section>
          )}

          {!isDraft && (
            <section
              className="plan-settings-card plan-settings-tools-card"
              aria-labelledby="chapter-danger-heading"
            >
              <div className="plan-settings-card-head">
                <p className="plan-kicker">DANGER ZONE</p>
                <h2 id="chapter-danger-heading">Delete chapter</h2>
              </div>
              <p className="plan-sync-diff-copy">
                Removes this chapter, its subchapters, and all stored photo
                versions permanently.
              </p>
              {!confirmingChapterDelete ? (
                <div>
                  <button
                    type="button"
                    className="plan-danger-button"
                    onClick={() => setConfirmingChapterDelete(true)}
                  >
                    Delete Chapter
                  </button>
                </div>
              ) : (
                <div className="plan-inline-confirm plan-inline-confirm-danger">
                  <span>
                    Permanently delete {details.title.trim() || chapter.title}{" "}
                    and all {totalPhotoCount}{" "}
                    {totalPhotoCount === 1 ? "photo" : "photos"}?
                  </span>
                  <div className="plan-inline-confirm-actions">
                    <button
                      type="button"
                      className="plan-confirm-delete-btn"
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
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {hasUnsavedChanges && !photoSelectMode && (
        <div
          className="plan-sticky-save-bar"
          role="region"
          aria-label="Unsaved changes"
        >
          <span>{unsavedLabel}</span>
          <div className="plan-sticky-save-actions">
            <button
              type="button"
              disabled={savingAllDrafts || metadataStatus === "saving"}
              onClick={discardDirtyDrafts}
            >
              Discard
            </button>
            <button
              type="button"
              className="plan-primary-button"
              disabled={savingAllDrafts || metadataStatus === "saving"}
              onClick={() => void saveAllDirtyDrafts()}
            >
              {savingAllDrafts || metadataStatus === "saving"
                ? "Saving..."
                : "Save Changes"}
            </button>
          </div>
        </div>
      )}

      {pendingNav && (
        <div
          className="plan-modal-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && !savingAllDrafts) {
              setPendingNav(null);
            }
          }}
        >
          <section
            className="plan-modal plan-unsaved-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="chapter-unsaved-title"
          >
            <div className="plan-modal-header">
              <div>
                <p className="plan-kicker">UNSAVED CHANGES</p>
                <h2 id="chapter-unsaved-title">Save your changes before leaving?</h2>
              </div>
              <button
                className="plan-icon-button"
                type="button"
                aria-label="Stay on current view"
                disabled={savingAllDrafts}
                onClick={() => setPendingNav(null)}
              >
                Close
              </button>
            </div>
            <p className="plan-unsaved-copy">
              {unsavedLabel}. Choose whether to save or discard them before
              moving to {pendingNav.label}.
            </p>
            <div className="plan-unsaved-actions">
              <button
                type="button"
                className="plan-primary-button"
                disabled={savingAllDrafts}
                onClick={async () => {
                  const next = pendingNav;
                  const saved = await saveAllDirtyDrafts();
                  setPendingNav(null);
                  if (saved) next.run();
                }}
              >
                {savingAllDrafts ? "Saving..." : "Save & continue"}
              </button>
              <button
                type="button"
                className="plan-danger-outline-button"
                disabled={savingAllDrafts}
                onClick={() => {
                  const next = pendingNav;
                  discardDirtyDrafts();
                  setPendingNav(null);
                  next.run();
                }}
              >
                Discard
              </button>
              <button
                type="button"
                disabled={savingAllDrafts}
                onClick={() => setPendingNav(null)}
              >
                Stay
              </button>
            </div>
          </section>
        </div>
      )}

      {photoSelectMode && activeTab === "photos" && !isCreatingSubchapter && (
        <BulkActionBar
          selectedCount={selectedPhotoIds.size}
          totalCount={activeSectionPhotos.length}
          entityLabel="photos"
          busy={bulkDeletingPhotos}
          onSelectAll={() =>
            setSelectedPhotoIds(
              new Set(activeSectionPhotos.map((photo) => photo.id)),
            )
          }
          onClear={() => {
            setSelectedPhotoIds(new Set());
            setLastSelectedPhotoId(null);
          }}
          onCancel={exitPhotoSelectMode}
          onDelete={() => {
            setBulkPhotoDeleteError("");
            setConfirmPhotoDeleteOpen(true);
          }}
        />
      )}

      <BulkDeleteConfirmModal
        isOpen={confirmPhotoDeleteOpen}
        title={`Delete ${selectedPhotoIds.size} ${selectedPhotoIds.size === 1 ? "photo" : "photos"}?`}
        impactSummary={`This permanently removes ${selectedPhotoIds.size} ${selectedPhotoIds.size === 1 ? "photo" : "photos"} from ${activeSectionTitle} and deletes all stored versions from storage.`}
        reassurance="If the cover photo is included, the first remaining photo becomes the new cover."
        deleting={bulkDeletingPhotos}
        error={bulkPhotoDeleteError}
        onCancel={() => {
          setConfirmPhotoDeleteOpen(false);
          setBulkPhotoDeleteError("");
        }}
        onConfirm={() => void confirmBulkDeletePhotos()}
      />

      {manageSubchaptersOpen && !confirmSubDeleteOpen && (
        <ManageSubchaptersModal
          isOpen
          subchapters={subchapters.map((subchapter) => ({
            id: subchapter.id,
            title: subchapter.title,
            eventDate: subchapter.event_date,
            endDate: subchapter.end_date,
            photoCount: subchapter.photos.length,
            linkedDayNumber:
              planDayBySubchapterId.get(subchapter.id)?.day_number ?? null,
          }))}
          selectedIds={selectedSubchapterIds}
          busy={bulkDeletingSubchapters}
          onToggle={toggleManageSubchapter}
          onSelectAll={() =>
            setSelectedSubchapterIds(
              new Set(subchapters.map((subchapter) => subchapter.id)),
            )
          }
          onClear={() => setSelectedSubchapterIds(new Set())}
          onClose={closeManageSubchapters}
          onDelete={() => {
            setBulkSubDeleteError("");
            setConfirmSubDeleteOpen(true);
          }}
        />
      )}

      <BulkDeleteConfirmModal
        isOpen={confirmSubDeleteOpen}
        title={`Delete ${selectedSubchaptersForDelete.length} ${selectedSubchaptersForDelete.length === 1 ? "subchapter" : "subchapters"}?`}
        impactSummary={`This permanently removes ${selectedSubchaptersForDelete.length} ${selectedSubchaptersForDelete.length === 1 ? "subchapter" : "subchapters"}${selectedSubchapterPhotoTotal > 0 ? ` and ${selectedSubchapterPhotoTotal} ${selectedSubchapterPhotoTotal === 1 ? "photo" : "photos"} inside them` : ""}.`}
        reassurance="Linked plan days stay safe and simply unlink from the deleted subchapters."
        deleting={bulkDeletingSubchapters}
        error={bulkSubDeleteError}
        onCancel={() => {
          setConfirmSubDeleteOpen(false);
          setBulkSubDeleteError("");
        }}
        onConfirm={() => void confirmBulkDeleteSubchapters()}
      />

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
      {pendingVideoUpload && (
        <VideoUploadModal
          open={Boolean(pendingVideoUpload)}
          files={pendingVideoUpload.files}
          targetChapterId={pendingVideoUpload.targetChapterId}
          targetTitle={pendingVideoUpload.targetTitle}
          remainingStorageBytes={Math.max(
            0,
            (profileQuota?.maxStorageBytes ?? MAX_STORAGE_BYTES_PER_USER) -
              (profileQuota?.storageBytes ?? 0),
          )}
          onClose={() => setPendingVideoUpload(null)}
          onUploaded={async (completed: VideoUploadCompletion[]) => {
            if (completed.length === 0 || !pendingVideoUpload) return;
            const targetId = pendingVideoUpload.targetChapterId;
            const isParentTarget =
              targetId === chapterId || targetId === chapter.id;
            const uploadedPhotos = completed.map((item) => item.photo);
            const existingPhotos = isParentTarget
              ? parentPhotosRef.current
              : subchaptersRef.current.find(
                  (subchapter) => subchapter.id === targetId,
                )?.photos ?? [];
            const nextPhotos = [...existingPhotos, ...uploadedPhotos];
            if (isParentTarget) {
              setParentPhotos(nextPhotos);
              parentPhotosRef.current = nextPhotos;
              await persistOrder(nextPhotos);
            } else {
              setSubchapters((current) =>
                current.map((subchapter) =>
                  subchapter.id === targetId
                    ? {
                        ...subchapter,
                        photos: nextPhotos,
                        photoCount: nextPhotos.length,
                      }
                    : subchapter,
                ),
              );
              await persistSubchapterOrder(targetId, nextPhotos);
            }
            router.refresh();
          }}
        />
      )}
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
  selectMode,
  selectedPhotoIds,
  onToggleSelectMode,
  onTogglePhotoSelect,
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
  selectMode: boolean;
  selectedPhotoIds: Set<string>;
  onToggleSelectMode: () => void;
  onTogglePhotoSelect: (photoId: string, shiftKey: boolean) => void;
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
        selectMode={selectMode}
        onToggleSelectMode={onToggleSelectMode}
        onSort={onSort}
      />
      {photos.length > 0 && (
        <section
          className={`builder-photo-grid ${selectMode ? "is-bulk-selecting" : ""}`}
          aria-label="Main chapter photos"
        >
          {photos.map((photo, index) => (
            <PhotoManagerCard
              key={photo.id}
              photo={photo}
              index={index}
              total={photos.length}
              cover={coverPhotoId === photo.id}
              reordering={reordering}
              dragging={draggedPhotoId === photo.id}
              selectMode={selectMode}
              selected={selectedPhotoIds.has(photo.id)}
              onToggleSelect={(shiftKey) => onTogglePhotoSelect(photo.id, shiftKey)}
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
  selectMode,
  onToggleSelectMode,
  onSort,
}: {
  photoCount: number;
  disabled: boolean;
  status: string;
  selectMode: boolean;
  onToggleSelectMode: () => void;
  onSort: () => void;
}) {
  if (photoCount === 0) return null;
  return (
    <div className="photo-sort-toolbar">
      <div className="photo-sort-toolbar-left">
        <span className="photo-sort-toolbar-count">Photos ({photoCount})</span>
        <button
          type="button"
          className={`bulk-select-utility-btn ${selectMode ? "is-active" : ""}`}
          aria-pressed={selectMode}
          disabled={disabled}
          onClick={onToggleSelectMode}
        >
          {selectMode ? "Done" : "Select"}
        </button>
        {status && (
          <span className="photo-sort-toolbar-status" role="status" aria-live="polite">
            {status}
          </span>
        )}
      </div>
      <div className="photo-sort-toolbar-actions">
        <button
          type="button"
          disabled={disabled || selectMode || photoCount < 2}
          onClick={onSort}
        >
          Sort by time taken
        </button>
      </div>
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
  selectMode,
  selected,
  onToggleSelect,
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
  selectMode: boolean;
  selected: boolean;
  onToggleSelect: (shiftKey: boolean) => void;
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
      className={`builder-photo-card ${dragging ? "builder-photo-card-dragging" : ""} ${selectMode ? "is-selectable" : ""} ${selected ? "is-selected" : ""}`}
      draggable={!selectMode && !reordering && !deleting}
      role={selectMode ? "checkbox" : undefined}
      aria-checked={selectMode ? selected : undefined}
      tabIndex={selectMode ? 0 : undefined}
      onClick={
        selectMode
          ? (event) => {
              event.preventDefault();
              onToggleSelect(event.shiftKey);
            }
          : undefined
      }
      onKeyDown={
        selectMode
          ? (event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                onToggleSelect(event.shiftKey);
              }
            }
          : undefined
      }
      onDragStart={(event) => {
        if (selectMode) {
          event.preventDefault();
          return;
        }
        event.dataTransfer.effectAllowed = "move";
        onDragStart();
      }}
      onDragEnd={onDragEnd}
      onDragOver={(event) => {
        if (selectMode) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "move";
      }}
      onDrop={(event) => {
        if (selectMode) return;
        event.preventDefault();
        onDrop();
      }}
    >
      <div className="builder-photo">
        {selectMode && (
          <span
            className={`bulk-card-checkbox ${selected ? "is-checked" : ""}`}
            aria-hidden="true"
          >
            {selected && (
              <svg viewBox="0 0 16 16">
                <path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
              </svg>
            )}
          </span>
        )}
        <Image
          src={photo.thumbUrl}
          alt={photo.alt || `Chapter photo ${index + 1}`}
          fill
          sizes="(min-width: 1200px) 28vw, (min-width: 720px) 44vw, 100vw"
          unoptimized
        />
        <span>{String(index + 1).padStart(2, "0")}</span>
        {photo.media_type === "video" && (
          <strong className="media-video-badge" aria-label="Video">
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M5 3.5l8 4.5-8 4.5V3.5z" fill="currentColor" />
            </svg>
            {photo.video_duration_seconds != null
              ? formatVideoDuration(photo.video_duration_seconds)
              : "Video"}
          </strong>
        )}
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
          disabled={selectMode}
          tabIndex={selectMode ? -1 : undefined}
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
          <button
            type="button"
            disabled={cover || selectMode}
            tabIndex={selectMode ? -1 : undefined}
            onClick={() => void onSetCover()}
          >
            {cover ? "Cover" : "Set as cover"}
          </button>
          <div>
            <button
              type="button"
              disabled={reordering || selectMode || index === 0}
              tabIndex={selectMode ? -1 : undefined}
              onClick={() => onMove("up")}
              aria-label="Move photo up"
            >
              ↑
            </button>
            <button
              type="button"
              disabled={reordering || selectMode || index === total - 1}
              tabIndex={selectMode ? -1 : undefined}
              onClick={() => onMove("down")}
              aria-label="Move photo down"
            >
              ↓
            </button>
            {!confirmingDelete ? (
              <button
                type="button"
                disabled={deleting || selectMode}
                tabIndex={selectMode ? -1 : undefined}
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
  const countries = getChapterCountries(chapter);
  return {
    title: chapter.title,
    subtitle: chapter.subtitle ?? "",
    eventDate,
    endDate,
    endDateCustomized: Boolean(chapter.end_date && chapter.end_date !== eventDate),
    visibility: chapter.visibility,
    allowDownloads: chapter.allow_downloads,
    country: serializeCountriesLegacy(countries) ?? "",
    countries,
    city: chapter.city ?? "",
    category: chapter.category ?? "",
    tag: chapter.tag ?? "",
  };
}

function EditorialSubchapterForm({
  details,
  onChange,
  initialFavoriteCountries,
  parentCountries,
  pending,
  onSubmit,
  onCancel,
}: {
  details: ChapterDetails;
  onChange: (details: ChapterDetails) => void;
  initialFavoriteCountries: string[];
  parentCountries: string[];
  pending: boolean;
  onSubmit: () => Promise<void>;
  onCancel: () => void;
}) {
  return (
    <div className="editorial-subchapter-card">
      <p className="chapter-kicker">NEW SUBCHAPTER</p>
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
        <CountrySelect
          value={details.country}
          initialFavoriteCountries={initialFavoriteCountries}
          suggestedCountries={parentCountries}
          onChange={(country) =>
            onChange({
              ...details,
              country,
              countries: country ? [country] : [],
            })
          }
        />
        <label>
          City
          <input
            value={details.city}
            onChange={(event) => onChange({ ...details, city: event.target.value })}
            placeholder="Add a city..."
          />
        </label>
        <label>
          Category
          <select
            value={details.category}
            onChange={(event) => onChange({ ...details, category: event.target.value })}
          >
            <option value="">Not set</option>
            {CHAPTER_CATEGORIES.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </label>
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
      </div>
      <SubchapterTagPicker
        value={details.tag}
        onChange={(tag) => onChange({ ...details, tag })}
      />
      <p className="chapter-subdetails-hint">
        Visibility starts with your chapter&apos;s setting and can be changed anytime.
      </p>
      <div className="subchapter-form-actions">
        <button
          type="button"
          className="plan-primary-button"
          disabled={pending || !details.title.trim()}
          onClick={() => void onSubmit()}
        >
          {pending ? "Creating..." : "Create Subchapter"}
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </div>
  );
}

function SubchapterDetailsForm({
  details,
  onChange,
  initialFavoriteCountries,
  parentCountries,
}: {
  details: ChapterDetails;
  onChange: (details: ChapterDetails) => void;
  initialFavoriteCountries: string[];
  parentCountries: string[];
}) {
  return (
    <div className="chapter-subdetails-form">
      <label className="plan-field">
        <span>Subchapter title</span>
        <input
          type="text"
          value={details.title}
          maxLength={MAX_CHAPTER_TITLE_LENGTH}
          onChange={(event) => onChange({ ...details, title: event.target.value })}
          placeholder="Name this subchapter..."
        />
        <ChapterLengthCounter
          length={details.title.length}
          max={MAX_CHAPTER_TITLE_LENGTH}
        />
      </label>
      <label className="plan-field">
        <span>Subtitle</span>
        <input
          type="text"
          value={details.subtitle}
          maxLength={MAX_CHAPTER_SUBTITLE_LENGTH}
          onChange={(event) => onChange({ ...details, subtitle: event.target.value })}
          placeholder="Set the scene..."
        />
        <ChapterLengthCounter
          length={details.subtitle.length}
          max={MAX_CHAPTER_SUBTITLE_LENGTH}
        />
      </label>
      <div className="subchapter-metadata-grid">
        <CountrySelect
          value={details.country}
          initialFavoriteCountries={initialFavoriteCountries}
          suggestedCountries={parentCountries}
          onChange={(country) =>
            onChange({
              ...details,
              country,
              countries: country ? [country] : [],
            })
          }
        />
        <label className="plan-field">
          <span>City</span>
          <input
            type="text"
            value={details.city}
            onChange={(event) => onChange({ ...details, city: event.target.value })}
            placeholder="Add a city..."
          />
        </label>
        <label className="plan-field plan-visibility-select">
          <span>Category</span>
          <select
            value={details.category}
            onChange={(event) => onChange({ ...details, category: event.target.value })}
          >
            <option value="">Not set</option>
            {CHAPTER_CATEGORIES.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </label>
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
        <label className="plan-field plan-visibility-select">
          <span>Visibility</span>
          <select
            value={details.visibility === "private" ? "private" : "shareable"}
            onChange={(event) =>
              onChange({
                ...details,
                visibility: event.target.value as ChapterDetails["visibility"],
              })
            }
          >
            <option value="private">Private</option>
            <option value="shareable">Link-only</option>
          </select>
        </label>
      </div>
      <SubchapterTagPicker
        value={details.tag}
        onChange={(tag) => onChange({ ...details, tag })}
      />
    </div>
  );
}

function SubchapterTagPicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (nextTag: string) => void;
}) {
  return (
    <div className="subchapter-tag-picker" role="group" aria-label="Subchapter tag (optional)">
      <span className="subchapter-tag-picker-label">Tag (optional)</span>
      <div className="subchapter-tag-chips">
        {SUBCHAPTER_TAGS.map((tag) => {
          const active = value === tag;
          return (
            <button
              key={tag}
              type="button"
              className={`subchapter-tag-chip ${active ? "is-active" : ""}`}
              aria-pressed={active}
              onClick={() => onChange(active ? "" : tag)}
            >
              {tag}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SubchapterPhotoWorkspace({
  targetChapterId,
  title,
  photos,
  uploads,
  failedUploads,
  sorting,
  sortStatus,
  draggedPhotoId,
  selectMode,
  selectedPhotoIds,
  onToggleSelectMode,
  onTogglePhotoSelect,
  onDragPhoto,
  onDropPhoto,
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
  title: string;
  photos: BuilderPhoto[];
  uploads: UploadStatus[];
  failedUploads: FailedUpload[];
  sorting: boolean;
  sortStatus: string;
  draggedPhotoId: string | null;
  selectMode: boolean;
  selectedPhotoIds: Set<string>;
  onToggleSelectMode: () => void;
  onTogglePhotoSelect: (photoId: string, shiftKey: boolean) => void;
  onDragPhoto: (photoId: string | null) => void;
  onDropPhoto: (photoId: string) => void;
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
      <PhotoDropzone
        targetChapterId={targetChapterId}
        targetTitle={title}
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
        selectMode={selectMode}
        onToggleSelectMode={onToggleSelectMode}
        onSort={onSort}
      />
      <section
        className={`builder-photo-grid ${selectMode ? "is-bulk-selecting" : ""}`}
        aria-label="Subchapter photos"
      >
        {photos.length === 0 ? (
          <div className="builder-empty">
            <p>No photos in this subchapter yet.</p>
            <span>Add a few photographs to begin arranging this subchapter.</span>
          </div>
        ) : (
          photos.map((photo, index) => (
            <PhotoManagerCard
              key={photo.id}
              photo={photo}
              index={index}
              total={photos.length}
              cover={photo.is_cover}
              reordering={false}
              dragging={draggedPhotoId === photo.id}
              selectMode={selectMode}
              selected={selectedPhotoIds.has(photo.id)}
              onToggleSelect={(shiftKey) => onTogglePhotoSelect(photo.id, shiftKey)}
              onDragStart={() => onDragPhoto(photo.id)}
              onDragEnd={() => onDragPhoto(null)}
              onDrop={() => onDropPhoto(photo.id)}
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
          ))
        )}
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
    left.countries.length === right.countries.length &&
    left.countries.every((item, idx) => item === right.countries[idx]) &&
    left.city === right.city &&
    left.category === right.category &&
    left.tag === right.tag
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
