import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  MAX_FILE_SIZE_BYTES,
  MAX_PHOTOS_PER_CHAPTER,
  MAX_STORAGE_BYTES_PER_USER,
} from "@/lib/quotas";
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
    .eq("id", input.chapterId)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!chapter) {
    return NextResponse.json({ error: "Chapter not found." }, { status: 403 });
  }

  const [
    { count: photoCount, error: photoCountError },
    { data: storagePhotos, error: storageError },
  ] = await Promise.all([
    supabase
      .from("photos")
      .select("id", { count: "exact", head: true })
      .eq("chapter_id", chapter.id),
    supabase
      .from("photos")
      .select("file_size_bytes, chapters!inner(owner_id)")
      .eq("chapters.owner_id", user.id),
  ]);
  if (photoCountError || storageError) {
    return NextResponse.json(
      { error: photoCountError?.message ?? storageError?.message },
      { status: 500 },
    );
  }
  if ((photoCount ?? 0) >= MAX_PHOTOS_PER_CHAPTER) {
    return NextResponse.json(
      { error: `This chapter has reached its ${MAX_PHOTOS_PER_CHAPTER}-photo limit.` },
      { status: 403 },
    );
  }
  const usedStorage = (storagePhotos ?? []).reduce(
    (total, photo) => total + (photo.file_size_bytes ?? 0),
    0,
  );
  if (usedStorage + input.fileSize > MAX_STORAGE_BYTES_PER_USER) {
    return NextResponse.json(
      { error: "Your account has reached the Friends Beta 1 GB storage limit." },
      { status: 403 },
    );
  }

  const originalKey = `chapters/${input.chapterId}/originals/${randomUUID()}.${extension}`;
  const uploadUrl = await generatePresignedPutUrl(originalKey, input.contentType);
  return NextResponse.json({ uploadUrl, originalKey });
}

function isPresignInput(
  input: unknown,
): input is { chapterId: string; contentType: string; fileSize: number; filename: string } {
  if (!input || typeof input !== "object") return false;
  const value = input as Record<string, unknown>;
  return (
    typeof value.chapterId === "string" &&
    typeof value.contentType === "string" &&
    typeof value.fileSize === "number" &&
    typeof value.filename === "string"
  );
}
