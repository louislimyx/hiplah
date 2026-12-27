"use client";

import {
  normalizeVideoMimeType,
  type AcceptedVideoMimeType,
  type VideoQualityPreset,
} from "@/lib/videoUploadRules";

export type LocalVideoMetadata = {
  file: File;
  name: string;
  sizeBytes: number;
  mimeType: AcceptedVideoMimeType | null;
  width: number;
  height: number;
  durationSeconds: number;
  lastModified: number;
};

export type CompressedVideoResult = {
  file: File;
  width: number;
  height: number;
  durationSeconds: number;
  mimeType: "video/mp4";
};

export function isWebCodecsSupported(): boolean {
  if (typeof window === "undefined") return false;
  return (
    typeof (window as unknown as { VideoEncoder?: unknown }).VideoEncoder ===
      "function" &&
    typeof (window as unknown as { VideoDecoder?: unknown }).VideoDecoder ===
      "function"
  );
}

export async function inspectLocalVideoMetadata(
  file: File,
): Promise<LocalVideoMetadata> {
  const mimeType = normalizeVideoMimeType(file.type, file.name);
  const base: LocalVideoMetadata = {
    file,
    name: file.name,
    sizeBytes: file.size,
    mimeType,
    width: 0,
    height: 0,
    durationSeconds: 0,
    lastModified: file.lastModified || Date.now(),
  };

  if (typeof document === "undefined") return base;

  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "metadata";
  video.muted = true;
  video.playsInline = true;

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        resolve();
      }, 6000);
      video.onloadedmetadata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("Unable to read video metadata."));
      };
      video.src = objectUrl;
    });

    return {
      ...base,
      width: video.videoWidth || 0,
      height: video.videoHeight || 0,
      durationSeconds: Number.isFinite(video.duration) ? video.duration : 0,
    };
  } catch {
    return base;
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

export async function extractVideoPosterBlob(
  file: File,
  durationSeconds = 0,
): Promise<{ blob: Blob; width: number; height: number; mimeType: "image/jpeg" }> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement("video");
  video.preload = "auto";
  video.muted = true;
  video.playsInline = true;
  video.crossOrigin = "anonymous";

  try {
    await new Promise<void>((resolve, reject) => {
      const timeout = window.setTimeout(() => resolve(), 8000);
      video.onloadeddata = () => {
        window.clearTimeout(timeout);
        resolve();
      };
      video.onerror = () => {
        window.clearTimeout(timeout);
        reject(new Error("Unable to decode video frame for poster."));
      };
      video.src = objectUrl;
    });

    const effectiveDuration =
      Number.isFinite(video.duration) && video.duration > 0
        ? video.duration
        : durationSeconds;
    const seekTarget =
      effectiveDuration > 0.7
        ? 0.5
        : effectiveDuration > 0.1
          ? effectiveDuration / 2
          : 0;

    if (seekTarget > 0) {
      await new Promise<void>((resolve) => {
        const timeout = window.setTimeout(() => resolve(), 3000);
        video.onseeked = () => {
          window.clearTimeout(timeout);
          resolve();
        };
        try {
          video.currentTime = seekTarget;
        } catch {
          window.clearTimeout(timeout);
          resolve();
        }
      });
    }

    const naturalW = video.videoWidth || 1280;
    const naturalH = video.videoHeight || 720;
    const maxEdge = 1280;
    const scale = Math.min(1, maxEdge / Math.max(naturalW, naturalH));
    const targetW = Math.max(2, Math.round(naturalW * scale));
    const targetH = Math.max(2, Math.round(naturalH * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas context unavailable for poster generation.");
    }
    ctx.drawImage(video, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (result) => {
          if (result) resolve(result);
          else reject(new Error("Unable to encode poster image."));
        },
        "image/jpeg",
        0.84,
      );
    });

    return {
      blob,
      width: naturalW,
      height: naturalH,
      mimeType: "image/jpeg",
    };
  } finally {
    video.removeAttribute("src");
    video.load();
    URL.revokeObjectURL(objectUrl);
  }
}

function makeEven(value: number): number {
  const rounded = Math.max(2, Math.round(value));
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

export async function compressVideoWithMediabunny(
  file: File,
  options: {
    preset: VideoQualityPreset;
    signal?: AbortSignal;
    onProgress?: (percent: number) => void;
  },
): Promise<CompressedVideoResult> {
  if (!isWebCodecsSupported()) {
    throw new Error("WebCodecs is not supported in this browser.");
  }
  if (options.signal?.aborted) {
    throw new DOMException("Compression canceled.", "AbortError");
  }

  // Dynamically import mediabunny so it is never bundled into initial page chunks.
  const mb = await import("mediabunny");

  const input = new mb.Input({
    source: new mb.BlobSource(file),
    formats: mb.ALL_FORMATS,
  });

  try {
    const videoTrack = await input.getPrimaryVideoTrack();
    if (!videoTrack) {
      throw new Error("No video track found in this file.");
    }

    const durationSeconds = (await input.computeDuration().catch(() => 0)) || 0;
    const naturalWidth = videoTrack.displayWidth || 1920;
    const naturalHeight = videoTrack.displayHeight || 1080;
    const maxLongestEdge = options.preset === "720p" ? 1280 : 1920;
    const longestEdge = Math.max(naturalWidth, naturalHeight);
    const needsResize = longestEdge > maxLongestEdge;

    let targetWidth = makeEven(naturalWidth);
    let targetHeight = makeEven(naturalHeight);
    if (needsResize) {
      const scale = maxLongestEdge / longestEdge;
      targetWidth = makeEven(naturalWidth * scale);
      targetHeight = makeEven(naturalHeight * scale);
    }

    const target = new mb.BufferTarget();
    const output = new mb.Output({
      format: new mb.Mp4OutputFormat({ fastStart: "in-memory" }),
      target,
    });

    const conversion = await mb.Conversion.init({
      input,
      output,
      tracks: "primary",
      video: {
        codec: "avc",
        quality:
          options.preset === "720p" ? mb.QUALITY_MEDIUM : mb.QUALITY_HIGH,
        width: targetWidth,
        height: targetHeight,
        fit: "contain",
        forceTranscode: true,
      },
      audio: {
        codec: "aac",
        bitrate: 128_000,
      },
      copy: {
        mode: "preferred",
      },
      showWarnings: false,
    });

    if (!conversion.isValid) {
      throw new Error("This video codec cannot be compressed in this browser.");
    }

    const onAbort = () => {
      void conversion.cancel();
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    conversion.onProgress = (progress) => {
      const pct = Math.min(99, Math.max(0, Math.round(progress * 100)));
      options.onProgress?.(pct);
    };

    try {
      await conversion.execute();
    } finally {
      options.signal?.removeEventListener("abort", onAbort);
    }

    if (options.signal?.aborted) {
      throw new DOMException("Compression canceled.", "AbortError");
    }

    if (!target.buffer || target.buffer.byteLength === 0) {
      throw new Error("Compressed output was empty.");
    }

    const baseName = file.name.replace(/\.[^.]+$/, "") || "video";
    const compressedFile = new File([target.buffer], `${baseName}.mp4`, {
      type: "video/mp4",
      lastModified: file.lastModified || Date.now(),
    });

    options.onProgress?.(100);

    return {
      file: compressedFile,
      width: targetWidth,
      height: targetHeight,
      durationSeconds,
      mimeType: "video/mp4",
    };
  } finally {
    input.dispose();
  }
}

export function putBlobWithProgress(
  url: string,
  blob: Blob,
  contentType: string,
  options: {
    signal?: AbortSignal;
    onProgress?: (percent: number) => void;
  } = {},
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (options.signal?.aborted) {
      reject(new DOMException("Upload canceled.", "AbortError"));
      return;
    }

    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("Content-Type", contentType);

    const onAbort = () => {
      xhr.abort();
    };
    options.signal?.addEventListener("abort", onAbort, { once: true });

    xhr.upload.onprogress = (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      const percent = Math.min(99, Math.round((event.loaded / event.total) * 100));
      options.onProgress?.(percent);
    };

    xhr.onload = () => {
      options.signal?.removeEventListener("abort", onAbort);
      if (xhr.status >= 200 && xhr.status < 300) {
        options.onProgress?.(100);
        resolve();
      } else {
        reject(new Error(`Storage upload failed (${xhr.status}).`));
      }
    };

    xhr.onerror = () => {
      options.signal?.removeEventListener("abort", onAbort);
      reject(new Error("Network error while uploading video."));
    };

    xhr.onabort = () => {
      options.signal?.removeEventListener("abort", onAbort);
      reject(new DOMException("Upload canceled.", "AbortError"));
    };

    xhr.send(blob);
  });
}
