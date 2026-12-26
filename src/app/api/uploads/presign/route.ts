import { apiErrorResponse } from "@/lib/apiError";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  MAX_FILE_SIZE_BYTES,
  MAX_PHOTOS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
  formatBytes,
} from "@/lib/quotas";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { generatePresignedPutUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";

const acceptedTypes = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  let input: unknown;
  try {
    input = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  if (!isPresignInput(input)) {
    return NextResponse.json({ error: "Invalid upload request." }, { status: 400 });
  }

  const extension = acceptedTypes.get(input.contentType);
  if (!extension) {
    return NextResponse.json(
      { error: "Only JPEG, PNG, and WebP images are supported." },
      { status: 415 },
    );
  }
  if (
    !Number.isSafeInteger(input.fileSize) ||
    input.fileSize <= 0 ||
    input.fileSize > MAX_FILE_SIZE_BYTES
  ) {
    return NextResponse.json(
      { error: "Images must be 25 MB or smaller." },
      { status: 413 },
    );
  }

  const { data: chapter } = await supabase
    .from("chapters")
    .select("id")
    .eq("id", input.targetChapterId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found." }, { status: 403 });
  }

  const { count: photoCount, error: photoCountError } = await supabase
    .from("photos")
    .select("id", { count: "exact", head: true })
    .eq("chapter_id", chapter.id);
  if (photoCountError) {
    return apiErrorResponse("api/uploads/presign", photoCountError, "Request failed. Please try again.", 500);
  }
  let totalStorageBytes = 0;
  try {
    totalStorageBytes = (await getUserQuotaUsage(supabase)).totalStorageBytes;
  } catch (error) {
    return apiErrorResponse("api/uploads/presign", error, "Unable to load quota.", 500);
  }
  if ((photoCount ?? 0) >= MAX_PHOTOS_PER_CHAPTER) {
    return NextResponse.json(
      { error: `This chapter has reached its ${MAX_PHOTOS_PER_CHAPTER}-photo limit.` },
      { status: 403 },
    );
  }
  if (totalStorageBytes + input.fileSize > MAX_STORAGE_BYTES_PER_USER) {
    return NextResponse.json(
      {
        error: `Your account has reached the Friends Beta ${formatBytes(MAX_STORAGE_BYTES_PER_USER)} storage limit.`,
      },
      { status: 403 },
    );
  }

  const originalKey = `chapters/${input.targetChapterId}/originals/${randomUUID()}.${extension}`;
  const uploadUrl = await generatePresignedPutUrl(originalKey, input.contentType);
  return NextResponse.json({ uploadUrl, originalKey });
}

function isPresignInput(
  input: unknown,
): input is {
  targetChapterId: string;
  contentType: string;
  fileSize: number;
  filename: string;
} {
  if (!input || typeof input !== "object") return false;
  const value = input as Record<string, unknown>;
  return (
    typeof value.targetChapterId === "string" &&
    typeof value.contentType === "string" &&
    typeof value.fileSize === "number" &&
    typeof value.filename === "string"
  );
}
