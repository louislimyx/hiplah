"use client";

export function isHeicFile(file: File) {
  const mimeType = file.type.toLowerCase();
  return (
    mimeType === "image/heic" ||
    mimeType === "image/heif" ||
    /\.hei[cf]$/i.test(file.name)
  );
}

export async function convertHeicToJpeg(file: File): Promise<File> {
  try {
    const { heicTo } = await import("heic-to");
    const jpeg = await heicTo({
      blob: file,
      type: "image/jpeg",
      quality: 0.92,
    });
    const name = file.name.replace(/\.hei[cf]$/i, ".jpg");

    return new File([jpeg], name, {
      type: "image/jpeg",
      lastModified: file.lastModified,
    });
  } catch {
    throw new Error(
      `Could not convert ${file.name} from HEIC. Try exporting as JPEG or re-uploading.`,
    );
  }
}
