import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/apiError";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { isUuid } from "@/lib/plans";
import {
  MAX_PHOTOS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
} from "@/lib/quotas";
import { generatePresignedPutUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import {
  ACCEPTED_POSTER_MIME_TO_EXTENSION,
  validateVideoUploadInput,
} from "@/lib/videoUploadRules";

const VIDEO_PRESIGN_EXPIRES_SECONDS = 15 * 60;
const POSTER_PRESIGN_EXPIRES_SECONDS = 5 * 60;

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

  if (!isVideoPresignInput(input)) {
    return NextResponse.json(
      { error: "Invalid video upload request." },
      { status: 400 },
    );
  }

  if (!isUuid(input.targetChapterId)) {
    return NextResponse.json({ error: "Invalid chapter ID." }, { status: 400 });
  }

  const posterContentType = input.posterContentType ?? "image/jpeg";
  const posterExtension = ACCEPTED_POSTER_MIME_TO_EXTENSION[posterContentType];
  if (!posterExtension) {
    return NextResponse.json(
      { error: "Poster image must be JPEG or WebP." },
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
      "api/uploads/video/presign",
      chapterError,
      "Unable to verify chapter access.",
      500,
    );
  }
  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found." }, { status: 403 });
  }

  const { count: itemCount, error: itemCountError } = await supabase
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("chapter_id", chapter.id);
  if (itemCountError) {
    return apiErrorResponse(
      "api/uploads/video/presign",
      itemCountError,
      "Unable to check chapter limit.",
      500,
    );
  }
  if ((itemCount ?? 0) >= MAX_PHOTOS_PER_CHAPTER) {
    return NextResponse.json(
      {
        error: `This chapter has reached its ${MAX_PHOTOS_PER_CHAPTER}-item limit.`,
      },
      { status: 403 },
    );
  }

  let totalStorageBytes = 0;
  try {
    totalStorageBytes = (await getUserQuotaUsage(supabase)).totalStorageBytes;
  } catch (error) {
    return apiErrorResponse(
      "api/uploads/video/presign",
      error,
      "Unable to load storage quota.",
      500,
    );
  }

  const validation = validateVideoUploadInput({
    mimeType: input.contentType,
    fileSizeBytes: input.fileSize,
    currentStorageBytes: totalStorageBytes,
    maxStorageBytes: MAX_STORAGE_BYTES_PER_USER,
  });
  if (!validation.ok) {
    return NextResponse.json(
      { error: validation.message },
      { status: validation.status },
    );
  }

  const mediaId = randomUUID();
  const videoKey = `chapters/${chapter.id}/videos/${mediaId}.${validation.extension}`;
  const posterKey = `chapters/${chapter.id}/posters/${mediaId}.${posterExtension}`;

  try {
    const [videoUploadUrl, posterUploadUrl] = await Promise.all([
      generatePresignedPutUrl(
        videoKey,
        validation.mimeType,
        VIDEO_PRESIGN_EXPIRES_SECONDS,
      ),
      generatePresignedPutUrl(
        posterKey,
        posterContentType,
        POSTER_PRESIGN_EXPIRES_SECONDS,
      ),
    ]);

    return NextResponse.json({
      videoUploadUrl,
      videoKey,
      posterUploadUrl,
      posterKey,
      remainingStorageBytes: Math.max(
        0,
        MAX_STORAGE_BYTES_PER_USER - totalStorageBytes,
      ),
    });
  } catch (error) {
    return apiErrorResponse(
      "api/uploads/video/presign",
      error,
      "Unable to prepare video upload.",
      500,
    );
  }
}

function isVideoPresignInput(
  input: unknown,
): input is {
  targetChapterId: string;
  contentType: string;
  fileSize: number;
  filename: string;
  posterContentType?: string;
} {
  if (!input || typeof input !== "object") return false;
  const value = input as Record<string, unknown>;
  return (
    typeof value.targetChapterId === "string" &&
    typeof value.contentType === "string" &&
    typeof value.fileSize === "number" &&
    typeof value.filename === "string" &&
    (value.posterContentType === undefined ||
      typeof value.posterContentType === "string")
  );
}
