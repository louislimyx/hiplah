import { HeadObjectCommand } from "@aws-sdk/client-s3";
import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/apiError";
import { BUILDER_PHOTO_COLUMNS } from "@/lib/data/chapters";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { isUuid } from "@/lib/plans";
import {
  MAX_PHOTOS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
  MAX_VIDEO_FILE_SIZE_BYTES,
  formatBytes,
} from "@/lib/quotas";
import { deleteR2Objects, generateMediaUrl, r2 } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import {
  MAX_VIDEO_POSTER_SIZE_BYTES,
  normalizeVideoMimeType,
  reduceAspectRatio,
} from "@/lib/videoUploadRules";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  if (!isVideoFinalizeInput(input)) {
    return NextResponse.json(
      { error: "Invalid video finalize request." },
      { status: 400 },
    );
  }

  if (!isUuid(input.targetChapterId)) {
    return NextResponse.json({ error: "Invalid chapter ID." }, { status: 400 });
  }

  if (!isSafeVideoKey(input.targetChapterId, input.videoKey)) {
    return NextResponse.json({ error: "Invalid video object key." }, { status: 400 });
  }
  if (!isSafePosterKey(input.targetChapterId, input.posterKey)) {
    return NextResponse.json({ error: "Invalid poster object key." }, { status: 400 });
  }

  const normalizedMime = normalizeVideoMimeType(input.videoMimeType);
  if (!normalizedMime) {
    return NextResponse.json(
      { error: "Only MP4, MOV, and WebM videos are supported." },
      { status: 415 },
    );
  }

  const { data: chapter, error: chapterError } = await supabase
    .from("chapters")
    .select("id")
    .eq("id", input.targetChapterId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (chapterError) {
    return apiErrorResponse(
      "api/uploads/video/finalize",
      chapterError,
      "Unable to verify chapter access.",
      500,
    );
  }
  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found." }, { status: 403 });
  }

  const bucket = process.env.R2_BUCKET_NAME;
  if (!bucket) {
    return apiErrorResponse(
      "api/uploads/video/finalize",
      new Error("R2_BUCKET_NAME is not configured."),
      "Storage is not configured.",
      500,
    );
  }

  const uploadedKeys = [input.videoKey, input.posterKey];

  try {
    const [videoHead, posterHead] = await Promise.all([
      r2.send(new HeadObjectCommand({ Bucket: bucket, Key: input.videoKey })),
      r2.send(new HeadObjectCommand({ Bucket: bucket, Key: input.posterKey })),
    ]);

    const videoSizeBytes = Number(videoHead.ContentLength ?? 0);
    const posterSizeBytes = Number(posterHead.ContentLength ?? 0);

    if (
      !Number.isSafeInteger(videoSizeBytes) ||
      videoSizeBytes <= 0 ||
      videoSizeBytes > MAX_VIDEO_FILE_SIZE_BYTES
    ) {
      await deleteR2Objects(uploadedKeys).catch((cleanupError) => {
        console.error("[api/uploads/video/finalize] R2 cleanup failed", cleanupError);
      });
      return apiErrorResponse(
        "api/uploads/video/finalize",
        new Error(`Video size out of bounds: ${videoSizeBytes}`),
        `The uploaded video is missing or exceeds ${formatBytes(MAX_VIDEO_FILE_SIZE_BYTES)}.`,
        413,
      );
    }

    if (
      !Number.isSafeInteger(posterSizeBytes) ||
      posterSizeBytes <= 0 ||
      posterSizeBytes > MAX_VIDEO_POSTER_SIZE_BYTES
    ) {
      await deleteR2Objects(uploadedKeys).catch((cleanupError) => {
        console.error("[api/uploads/video/finalize] R2 cleanup failed", cleanupError);
      });
      return apiErrorResponse(
        "api/uploads/video/finalize",
        new Error(`Poster size out of bounds: ${posterSizeBytes}`),
        "The video poster thumbnail is missing or too large.",
        413,
      );
    }

    const [{ totalStorageBytes }, { count: itemCount, error: itemCountError }] =
      await Promise.all([
        getUserQuotaUsage(supabase),
        supabase
          .from("photos")
          .select("id", { count: "exact", head: true })
          .eq("chapter_id", chapter.id),
      ]);
    if (itemCountError) {
      await deleteR2Objects(uploadedKeys).catch(() => {});
      return apiErrorResponse(
        "api/uploads/video/finalize",
        itemCountError,
        "Unable to check chapter limit.",
        500,
      );
    }

    if ((itemCount ?? 0) >= MAX_PHOTOS_PER_CHAPTER) {
      await deleteR2Objects(uploadedKeys).catch(() => {});
      return apiErrorResponse(
        "api/uploads/video/finalize",
        new Error("Chapter item limit exceeded"),
        `This chapter has reached its ${MAX_PHOTOS_PER_CHAPTER}-item limit.`,
        413,
      );
    }

    if (
      totalStorageBytes + videoSizeBytes + posterSizeBytes >
      MAX_STORAGE_BYTES_PER_USER
    ) {
      await deleteR2Objects(uploadedKeys).catch(() => {});
      return apiErrorResponse(
        "api/uploads/video/finalize",
        new Error("User storage quota exceeded on finalize"),
        `Your account has reached the Friends Beta ${formatBytes(MAX_STORAGE_BYTES_PER_USER)} storage limit.`,
        413,
      );
    }

    const { data: lastPhoto, error: sortError } = await supabase
      .from("photos")
      .select("sort_order")
      .eq("chapter_id", chapter.id)
      .order("sort_order", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (sortError) {
      await deleteR2Objects(uploadedKeys).catch(() => {});
      return apiErrorResponse(
        "api/uploads/video/finalize",
        sortError,
        "Unable to determine media order.",
        500,
      );
    }

    const sortOrder = (lastPhoto?.sort_order ?? -1) + 1;
    const { aspectRatio, orientation } = reduceAspectRatio(
      input.width,
      input.height,
    );
    const safeDuration =
      typeof input.durationSeconds === "number" &&
      Number.isFinite(input.durationSeconds) &&
      input.durationSeconds >= 0 &&
      input.durationSeconds <= 86400
        ? Number(input.durationSeconds.toFixed(2))
        : null;
    const safeTakenAt =
      typeof input.fallbackTakenAt === "string" &&
      Number.isFinite(new Date(input.fallbackTakenAt).valueOf())
        ? new Date(input.fallbackTakenAt).toISOString()
        : null;
    const safeFilename =
      typeof input.originalFilename === "string" && input.originalFilename.trim()
        ? input.originalFilename.trim().slice(0, 255)
        : null;

    const { data: photo, error: insertError } = await supabase
      .from("photos")
      .insert({
        chapter_id: chapter.id,
        src: input.posterKey,
        original_key: input.videoKey,
        display_key: input.posterKey,
        thumb_key: input.posterKey,
        media_type: "video",
        video_key: input.videoKey,
        video_mime_type: normalizedMime,
        video_duration_seconds: safeDuration,
        video_size_bytes: videoSizeBytes,
        file_size_bytes: posterSizeBytes,
        original_filename: safeFilename,
        alt: safeFilename ? `Video ${safeFilename}` : "Chapter video",
        aspect_ratio: aspectRatio,
        orientation,
        taken_at: safeTakenAt,
        sort_order: sortOrder,
      })
      .select(BUILDER_PHOTO_COLUMNS)
      .single();

    if (insertError) {
      await deleteR2Objects(uploadedKeys).catch(() => {});
      return apiErrorResponse(
        "api/uploads/video/finalize",
        insertError,
        "Unable to save video.",
        500,
      );
    }

    const [posterUrl, videoUrl] = await Promise.all([
      generateMediaUrl(input.posterKey),
      generateMediaUrl(input.videoKey),
    ]);

    return NextResponse.json({
      photo: {
        ...photo,
        thumbUrl: posterUrl,
        displayUrl: posterUrl,
        videoUrl,
      },
      takenAt: photo.taken_at,
      fallbackTakenAt: safeTakenAt,
      fileHash: photo.file_hash,
      originalFilename: photo.original_filename,
    });
  } catch (error) {
    await deleteR2Objects(uploadedKeys).catch((cleanupError) => {
      console.error("[api/uploads/video/finalize] R2 cleanup failed", cleanupError);
    });
    return apiErrorResponse(
      "api/uploads/video/finalize",
      error,
      "Video finalize failed. Please try again.",
      500,
    );
  }
}

function isVideoFinalizeInput(
  input: unknown,
): input is {
  targetChapterId: string;
  videoKey: string;
  posterKey: string;
  videoMimeType: string;
  durationSeconds?: number | null;
  width?: number | null;
  height?: number | null;
  originalFilename?: string | null;
  fallbackTakenAt?: string | null;
} {
  if (!input || typeof input !== "object") return false;
  const value = input as Record<string, unknown>;
  return (
    typeof value.targetChapterId === "string" &&
    typeof value.videoKey === "string" &&
    typeof value.posterKey === "string" &&
    typeof value.videoMimeType === "string" &&
    (value.durationSeconds === undefined ||
      value.durationSeconds === null ||
      typeof value.durationSeconds === "number") &&
    (value.width === undefined ||
      value.width === null ||
      typeof value.width === "number") &&
    (value.height === undefined ||
      value.height === null ||
      typeof value.height === "number") &&
    (value.originalFilename === undefined ||
      value.originalFilename === null ||
      typeof value.originalFilename === "string") &&
    (value.fallbackTakenAt === undefined ||
      value.fallbackTakenAt === null ||
      typeof value.fallbackTakenAt === "string")
  );
}

function isSafeVideoKey(chapterId: string, key: string) {
  const prefix = `chapters/${chapterId}/videos/`;
  const filename = key.startsWith(prefix) ? key.slice(prefix.length) : "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(mp4|mov|webm)$/i.test(
    filename,
  );
}

function isSafePosterKey(chapterId: string, key: string) {
  const prefix = `chapters/${chapterId}/posters/`;
  const filename = key.startsWith(prefix) ? key.slice(prefix.length) : "";
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|webp)$/i.test(
    filename,
  );
}
