import {
  MAX_STORAGE_BYTES_PER_USER,
  MAX_VIDEO_FILE_SIZE_BYTES,
  formatBytes,
} from "@/lib/quotas";

export { MAX_VIDEO_FILE_SIZE_BYTES };

export const MAX_VIDEO_POSTER_SIZE_BYTES = 5 * 1024 * 1024;
export const AUTO_UPLOAD_VIDEO_MAX_BYTES = 10 * 1024 * 1024;
export const AUTO_UPLOAD_VIDEO_MAX_LONG_EDGE = 1920;
export const AUTO_UPLOAD_VIDEO_MAX_SHORT_EDGE = 1080;

export const ACCEPTED_VIDEO_MIME_TYPES = [
  "video/mp4",
  "video/quicktime",
  "video/webm",
] as const;

export type AcceptedVideoMimeType = (typeof ACCEPTED_VIDEO_MIME_TYPES)[number];

export const VIDEO_MIME_TO_EXTENSION: Record<AcceptedVideoMimeType, string> = {
  "video/mp4": "mp4",
  "video/quicktime": "mov",
  "video/webm": "webm",
};

export const ACCEPTED_POSTER_MIME_TO_EXTENSION: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export const VIDEO_ACCEPT_ATTRIBUTE = ACCEPTED_VIDEO_MIME_TYPES.join(",");

export const CHAPTER_MEDIA_ACCEPT_ATTRIBUTE =
  "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,video/mp4,video/quicktime,video/webm,.mp4,.mov,.webm";

export type VideoQualityPreset = "1080p" | "720p";

export function normalizeVideoMimeType(
  rawMime: string | null | undefined,
  filename?: string | null,
): AcceptedVideoMimeType | null {
  const base = (rawMime ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (
    base === "video/mp4" ||
    base === "video/quicktime" ||
    base === "video/webm"
  ) {
    return base;
  }
  const lowerName = (filename ?? "").trim().toLowerCase();
  if (lowerName.endsWith(".mp4") || lowerName.endsWith(".m4v")) {
    return "video/mp4";
  }
  if (lowerName.endsWith(".mov")) {
    return "video/quicktime";
  }
  if (lowerName.endsWith(".webm")) {
    return "video/webm";
  }
  return null;
}

export function isVideoFile(file: { type?: string; name?: string }): boolean {
  const base = (file.type ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  if (base.startsWith("video/")) return true;
  return normalizeVideoMimeType(file.type, file.name) !== null;
}

export function getVideoExtensionForMime(
  mimeType: string,
): string | null {
  const normalized = normalizeVideoMimeType(mimeType);
  if (!normalized) return null;
  return VIDEO_MIME_TO_EXTENSION[normalized];
}

export type VideoUploadValidationResult =
  | { ok: true; mimeType: AcceptedVideoMimeType; extension: string }
  | {
      ok: false;
      status: number;
      reason:
        | "unsupported_mime"
        | "invalid_size"
        | "exceeds_max_file_size"
        | "exceeds_quota";
      message: string;
    };

export function validateVideoUploadInput(input: {
  mimeType: string;
  fileSizeBytes: number;
  currentStorageBytes: number;
  maxStorageBytes?: number;
  maxVideoSizeBytes?: number;
}): VideoUploadValidationResult {
  const maxStorageBytes = input.maxStorageBytes ?? MAX_STORAGE_BYTES_PER_USER;
  const maxVideoSizeBytes = input.maxVideoSizeBytes ?? MAX_VIDEO_FILE_SIZE_BYTES;

  const normalizedMime = normalizeVideoMimeType(input.mimeType);
  if (!normalizedMime) {
    return {
      ok: false,
      status: 415,
      reason: "unsupported_mime",
      message: "Only MP4, MOV, and WebM videos are supported.",
    };
  }

  if (!Number.isSafeInteger(input.fileSizeBytes) || input.fileSizeBytes <= 0) {
    return {
      ok: false,
      status: 400,
      reason: "invalid_size",
      message: "Video file size is invalid.",
    };
  }

  if (input.fileSizeBytes > maxVideoSizeBytes) {
    return {
      ok: false,
      status: 413,
      reason: "exceeds_max_file_size",
      message: `Videos must be ${formatBytes(maxVideoSizeBytes)} or smaller.`,
    };
  }

  if (input.currentStorageBytes + input.fileSizeBytes > maxStorageBytes) {
    return {
      ok: false,
      status: 413,
      reason: "exceeds_quota",
      message: `Your account has reached the Friends Beta ${formatBytes(maxStorageBytes)} storage limit.`,
    };
  }

  return {
    ok: true,
    mimeType: normalizedMime,
    extension: VIDEO_MIME_TO_EXTENSION[normalizedMime],
  };
}

export function shouldSkipVideoCompressionPrompt(
  items: {
    sizeBytes: number;
    width: number;
    height: number;
    mimeType: AcceptedVideoMimeType | null;
  }[],
  remainingStorageBytes: number,
): boolean {
  if (items.length === 0) return false;
  let totalBytes = 0;
  for (const item of items) {
    if (!item.mimeType) return false;
    if (item.sizeBytes <= 0 || item.sizeBytes > AUTO_UPLOAD_VIDEO_MAX_BYTES) {
      return false;
    }
    const longestEdge = Math.max(item.width || 0, item.height || 0);
    const shortestEdge = Math.min(item.width || 0, item.height || 0);
    if (
      longestEdge > AUTO_UPLOAD_VIDEO_MAX_LONG_EDGE ||
      shortestEdge > AUTO_UPLOAD_VIDEO_MAX_SHORT_EDGE
    ) {
      return false;
    }
    totalBytes += item.sizeBytes;
  }
  return totalBytes <= remainingStorageBytes;
}

export type CompressionDecision = {
  action:
    | "use_compressed"
    | "auto_upload_original"
    | "fallback_original"
    | "blocked";
  canUploadOriginal: boolean;
  savedBytes: number;
  savedPercent: number;
  reason: string;
};

export function decideVideoCompressionOutcome(input: {
  originalSizeBytes: number;
  compressedSizeBytes?: number | null;
  compressionError?: string | null;
  webCodecsSupported: boolean;
  remainingQuotaBytes: number;
  maxVideoSizeBytes?: number;
}): CompressionDecision {
  const maxVideoSizeBytes = input.maxVideoSizeBytes ?? MAX_VIDEO_FILE_SIZE_BYTES;
  const canUploadOriginal =
    input.originalSizeBytes > 0 &&
    input.originalSizeBytes <= maxVideoSizeBytes &&
    input.originalSizeBytes <= input.remainingQuotaBytes;

  if (!input.webCodecsSupported) {
    return {
      action: canUploadOriginal ? "fallback_original" : "blocked",
      canUploadOriginal,
      savedBytes: 0,
      savedPercent: 0,
      reason: canUploadOriginal
        ? "In-browser compression is not supported on this browser. You can upload the original video instead."
        : "In-browser compression is not supported on this browser, and the original file exceeds the upload or storage limit.",
    };
  }

  if (input.compressionError) {
    return {
      action: canUploadOriginal ? "fallback_original" : "blocked",
      canUploadOriginal,
      savedBytes: 0,
      savedPercent: 0,
      reason: canUploadOriginal
        ? "Compression could not finish on this clip. You can upload the original video instead."
        : "Compression could not finish on this clip, and the original file exceeds the upload or storage limit.",
    };
  }

  const compressedSize = input.compressedSizeBytes ?? 0;
  if (compressedSize <= 0) {
    return {
      action: canUploadOriginal ? "fallback_original" : "blocked",
      canUploadOriginal,
      savedBytes: 0,
      savedPercent: 0,
      reason: canUploadOriginal
        ? "Compressed output was empty. You can upload the original video instead."
        : "Compressed output was empty and the original file exceeds the upload or storage limit.",
    };
  }

  // If compressed is larger than or equal to original, auto-proceed with original when eligible
  if (compressedSize >= input.originalSizeBytes) {
    return {
      action: canUploadOriginal ? "auto_upload_original" : "blocked",
      canUploadOriginal,
      savedBytes: 0,
      savedPercent: 0,
      reason: canUploadOriginal
        ? "Already compact · uploading original..."
        : "Compressed output was not smaller and the file exceeds the upload or storage limit.",
    };
  }

  if (
    compressedSize > maxVideoSizeBytes ||
    compressedSize > input.remainingQuotaBytes
  ) {
    return {
      action: "blocked",
      canUploadOriginal,
      savedBytes: Math.max(0, input.originalSizeBytes - compressedSize),
      savedPercent: Math.round(
        ((input.originalSizeBytes - compressedSize) / input.originalSizeBytes) *
          100,
      ),
      reason:
        compressedSize > maxVideoSizeBytes
          ? `Even after compression, this clip is larger than the ${formatBytes(maxVideoSizeBytes)} limit. Try 720p or trim the clip.`
          : "Even after compression, this clip exceeds your remaining storage space. Try 720p or free up space.",
    };
  }

  const savedBytes = input.originalSizeBytes - compressedSize;
  const savedPercent = Math.round(
    (savedBytes / input.originalSizeBytes) * 100,
  );
  return {
    action: "use_compressed",
    canUploadOriginal,
    savedBytes,
    savedPercent,
    reason: `Compressed cleanly (${formatBytes(input.originalSizeBytes)} -> ${formatBytes(compressedSize)}, saved ${savedPercent}%).`,
  };
}

export function formatVideoDuration(
  seconds: number | null | undefined,
): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return "0:00";
  }
  const totalSeconds = Math.round(seconds);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${minutes}:${String(secs).padStart(2, "0")}`;
}

export function reduceAspectRatio(
  width: number | null | undefined,
  height: number | null | undefined,
): { aspectRatio: string; orientation: "landscape" | "portrait" } {
  const safeW =
    typeof width === "number" && Number.isFinite(width) && width > 0
      ? Math.round(width)
      : 16;
  const safeH =
    typeof height === "number" && Number.isFinite(height) && height > 0
      ? Math.round(height)
      : 9;
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
  const divisor = gcd(safeW, safeH) || 1;
  return {
    aspectRatio: `${safeW / divisor} / ${safeH / divisor}`,
    orientation: safeH > safeW ? "portrait" : "landscape",
  };
}
