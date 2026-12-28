import { describe, expect, it } from "vitest";
import {
  AUTO_UPLOAD_VIDEO_MAX_BYTES,
  MAX_VIDEO_FILE_SIZE_BYTES,
  decideVideoCompressionOutcome,
  formatVideoDuration,
  getVideoExtensionForMime,
  isVideoFile,
  normalizeVideoMimeType,
  reduceAspectRatio,
  shouldSkipVideoCompressionPrompt,
  validateVideoUploadInput,
} from "@/lib/videoUploadRules";
import { isOfflineCacheableMediaMime } from "@/lib/offline/db";

const MB = 1024 * 1024;

describe("videoUploadRules - MIME & file detection", () => {
  it("normalizes supported video MIME types including codec parameters", () => {
    expect(normalizeVideoMimeType("video/mp4")).toBe("video/mp4");
    expect(normalizeVideoMimeType('video/mp4; codecs="avc1.42E01E"')).toBe(
      "video/mp4",
    );
    expect(normalizeVideoMimeType("video/quicktime")).toBe("video/quicktime");
    expect(normalizeVideoMimeType("video/webm; codecs=vp9")).toBe("video/webm");
  });

  it("falls back to filename extension when browser leaves MIME blank", () => {
    expect(normalizeVideoMimeType("", "holiday.MOV")).toBe("video/quicktime");
    expect(normalizeVideoMimeType("", "clip.mp4")).toBe("video/mp4");
    expect(normalizeVideoMimeType("", "walk.webm")).toBe("video/webm");
    expect(normalizeVideoMimeType("image/jpeg", "photo.jpg")).toBeNull();
    expect(normalizeVideoMimeType("video/x-msvideo", "old.avi")).toBeNull();
  });

  it("detects video files and maps extensions cleanly", () => {
    expect(isVideoFile({ type: "video/mp4", name: "a.mp4" })).toBe(true);
    expect(isVideoFile({ type: "", name: "clip.mov" })).toBe(true);
    expect(isVideoFile({ type: "image/heic", name: "IMG_001.heic" })).toBe(
      false,
    );
    expect(getVideoExtensionForMime("video/mp4")).toBe("mp4");
    expect(getVideoExtensionForMime("video/quicktime")).toBe("mov");
    expect(getVideoExtensionForMime("video/webm")).toBe("webm");
    expect(getVideoExtensionForMime("image/png")).toBeNull();
  });
});

describe("videoUploadRules - size & quota validation", () => {
  it("accepts valid video within 150 MB cap and account quota", () => {
    const result = validateVideoUploadInput({
      mimeType: "video/mp4",
      fileSizeBytes: 24 * MB,
      currentStorageBytes: 100 * MB,
      maxStorageBytes: 500 * MB,
    });
    expect(result).toEqual({ ok: true, mimeType: "video/mp4", extension: "mp4" });
  });

  it("rejects unsupported MIME with 415", () => {
    const result = validateVideoUploadInput({
      mimeType: "video/x-matroska",
      fileSizeBytes: 10 * MB,
      currentStorageBytes: 0,
      maxStorageBytes: 500 * MB,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(415);
      expect(result.reason).toBe("unsupported_mime");
    }
  });

  it("rejects invalid file sizes with 400", () => {
    const result = validateVideoUploadInput({
      mimeType: "video/mp4",
      fileSizeBytes: 0,
      currentStorageBytes: 0,
      maxStorageBytes: 500 * MB,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(400);
      expect(result.reason).toBe("invalid_size");
    }
  });

  it("rejects videos over 150 MB cap with 413", () => {
    const result = validateVideoUploadInput({
      mimeType: "video/quicktime",
      fileSizeBytes: MAX_VIDEO_FILE_SIZE_BYTES + 1,
      currentStorageBytes: 0,
      maxStorageBytes: 500 * MB,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(413);
      expect(result.reason).toBe("exceeds_max_file_size");
    }
  });

  it("rejects videos exceeding remaining user storage quota with 413", () => {
    const result = validateVideoUploadInput({
      mimeType: "video/webm",
      fileSizeBytes: 60 * MB,
      currentStorageBytes: 460 * MB,
      maxStorageBytes: 500 * MB,
    });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.status).toBe(413);
      expect(result.reason).toBe("exceeds_quota");
    }
  });
});

describe("videoUploadRules - compression vs original fallback decisions", () => {
  it("uses compressed file when smaller and within caps", () => {
    const decision = decideVideoCompressionOutcome({
      originalSizeBytes: 118 * MB,
      compressedSizeBytes: 24 * MB,
      webCodecsSupported: true,
      remainingQuotaBytes: 300 * MB,
    });
    expect(decision.action).toBe("use_compressed");
    expect(decision.savedBytes).toBe(94 * MB);
    expect(decision.savedPercent).toBe(80);
  });

  it("falls back to original when WebCodecs is unsupported and original fits", () => {
    const decision = decideVideoCompressionOutcome({
      originalSizeBytes: 80 * MB,
      webCodecsSupported: false,
      remainingQuotaBytes: 200 * MB,
    });
    expect(decision.action).toBe("fallback_original");
    expect(decision.canUploadOriginal).toBe(true);
  });

  it("blocks when WebCodecs is unsupported and original exceeds 150 MB cap", () => {
    const decision = decideVideoCompressionOutcome({
      originalSizeBytes: 180 * MB,
      webCodecsSupported: false,
      remainingQuotaBytes: 400 * MB,
    });
    expect(decision.action).toBe("blocked");
    expect(decision.canUploadOriginal).toBe(false);
  });

  it("falls back to original when compression errors and original fits", () => {
    const decision = decideVideoCompressionOutcome({
      originalSizeBytes: 50 * MB,
      compressionError: "Unsupported codec",
      webCodecsSupported: true,
      remainingQuotaBytes: 200 * MB,
    });
    expect(decision.action).toBe("fallback_original");
    expect(decision.canUploadOriginal).toBe(true);
  });

  it("auto-uploads original without pausing when compressed output is larger than or equal to original", () => {
    const decision = decideVideoCompressionOutcome({
      originalSizeBytes: 20 * MB,
      compressedSizeBytes: 25 * MB,
      webCodecsSupported: true,
      remainingQuotaBytes: 200 * MB,
    });
    expect(decision.action).toBe("auto_upload_original");
    expect(decision.canUploadOriginal).toBe(true);
    expect(decision.reason).toContain("Already compact");
  });

  it("skips compression prompt when every selected video is <= 10 MB, <= 1080p, and within quota", () => {
    expect(
      shouldSkipVideoCompressionPrompt(
        [
          {
            sizeBytes: AUTO_UPLOAD_VIDEO_MAX_BYTES,
            width: 1920,
            height: 1080,
            mimeType: "video/mp4",
          },
        ],
        50 * MB,
      ),
    ).toBe(true);

    // Portrait 1080p (1080x1920) is also <= 1080p
    expect(
      shouldSkipVideoCompressionPrompt(
        [
          {
            sizeBytes: 6 * MB,
            width: 1080,
            height: 1920,
            mimeType: "video/quicktime",
          },
        ],
        50 * MB,
      ),
    ).toBe(true);
  });

  it("shows compression prompt when a video exceeds 10 MB, exceeds 1080p (4K), or exceeds remaining quota", () => {
    // Over 10 MB
    expect(
      shouldSkipVideoCompressionPrompt(
        [
          {
            sizeBytes: AUTO_UPLOAD_VIDEO_MAX_BYTES + 1,
            width: 1920,
            height: 1080,
            mimeType: "video/mp4",
          },
        ],
        200 * MB,
      ),
    ).toBe(false);

    // 4K resolution even if <= 10 MB
    expect(
      shouldSkipVideoCompressionPrompt(
        [
          {
            sizeBytes: 8 * MB,
            width: 3840,
            height: 2160,
            mimeType: "video/mp4",
          },
        ],
        200 * MB,
      ),
    ).toBe(false);

    // Exceeds remaining quota
    expect(
      shouldSkipVideoCompressionPrompt(
        [
          {
            sizeBytes: 8 * MB,
            width: 1280,
            height: 720,
            mimeType: "video/mp4",
          },
        ],
        5 * MB,
      ),
    ).toBe(false);
  });

  it("blocks when even compressed clip exceeds remaining quota", () => {
    const decision = decideVideoCompressionOutcome({
      originalSizeBytes: 120 * MB,
      compressedSizeBytes: 45 * MB,
      webCodecsSupported: true,
      remainingQuotaBytes: 30 * MB,
    });
    expect(decision.action).toBe("blocked");
    expect(decision.canUploadOriginal).toBe(false);
  });
});

describe("videoUploadRules - formatting & offline safeguard", () => {
  it("formats video durations cleanly", () => {
    expect(formatVideoDuration(0)).toBe("0:00");
    expect(formatVideoDuration(24)).toBe("0:24");
    expect(formatVideoDuration(65)).toBe("1:05");
    expect(formatVideoDuration(3661)).toBe("1:01:01");
    expect(formatVideoDuration(null)).toBe("0:00");
    expect(formatVideoDuration(undefined)).toBe("0:00");
    expect(formatVideoDuration(-5)).toBe("0:00");
  });

  it("reduces aspect ratios and determines orientation", () => {
    expect(reduceAspectRatio(1920, 1080)).toEqual({
      aspectRatio: "16 / 9",
      orientation: "landscape",
    });
    expect(reduceAspectRatio(1080, 1920)).toEqual({
      aspectRatio: "9 / 16",
      orientation: "portrait",
    });
    expect(reduceAspectRatio(null, null)).toEqual({
      aspectRatio: "16 / 9",
      orientation: "landscape",
    });
  });

  it("skips caching raw video MIME types in offline IndexedDB while allowing posters and PDFs", () => {
    expect(isOfflineCacheableMediaMime("video/mp4")).toBe(false);
    expect(isOfflineCacheableMediaMime("video/quicktime")).toBe(false);
    expect(isOfflineCacheableMediaMime("video/webm; codecs=vp9")).toBe(false);
    expect(isOfflineCacheableMediaMime("image/jpeg")).toBe(true);
    expect(isOfflineCacheableMediaMime("image/webp")).toBe(true);
    expect(isOfflineCacheableMediaMime("application/pdf")).toBe(true);
  });
});
