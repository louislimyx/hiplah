"use client";

import { MAX_VAULT_FILE_SIZE_BYTES, formatBytes } from "@/lib/quotas";
import type { VaultAttachment } from "@/lib/vault-types";

const ACCEPTED_DIRECT_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
  "image/webp",
]);

function isHeicFile(file: File): boolean {
  const type = file.type.toLowerCase();
  const name = file.name.toLowerCase();
  return (
    type === "image/heic" ||
    type === "image/heif" ||
    name.endsWith(".heic") ||
    name.endsWith(".heif")
  );
}

async function computeSha256Hex(blob: Blob): Promise<string | null> {
  if (typeof crypto === "undefined" || !crypto.subtle) return null;
  try {
    const buf = await blob.arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", buf);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, "0"))
      .join("");
  } catch {
    return null;
  }
}

async function normalizeFileForVault(file: File): Promise<{
  blob: Blob;
  contentType: string;
  filename: string;
}> {
  if (isHeicFile(file)) {
    const { heicTo } = await import("heic-to");
    const converted = await heicTo({
      blob: file,
      type: "image/jpeg",
      quality: 0.9,
    });
    const baseName = file.name.replace(/\.(heic|heif)$/i, "") || "ticket";
    return {
      blob: converted,
      contentType: "image/jpeg",
      filename: `${baseName}.jpg`,
    };
  }

  let contentType = file.type.toLowerCase();
  if (!contentType && file.name.toLowerCase().endsWith(".pdf")) {
    contentType = "application/pdf";
  }
  if (!ACCEPTED_DIRECT_TYPES.has(contentType)) {
    throw new Error(
      "Only PDF, JPEG, PNG, WebP, and HEIC files are supported.",
    );
  }

  return {
    blob: file,
    contentType,
    filename: file.name || "booking-file",
  };
}

export async function uploadVaultAttachment(params: {
  vaultId: string;
  bookingId: string;
  file: File;
  isPrimary?: boolean;
}): Promise<VaultAttachment> {
  const { vaultId, bookingId, file, isPrimary } = params;
  const normalized = await normalizeFileForVault(file);

  if (normalized.blob.size > MAX_VAULT_FILE_SIZE_BYTES) {
    throw new Error(
      `File exceeds the ${formatBytes(MAX_VAULT_FILE_SIZE_BYTES)} limit.`,
    );
  }

  const fileHash = await computeSha256Hex(normalized.blob);

  const presignRes = await fetch(
    `/api/vault/${vaultId}/bookings/${bookingId}/attachments/presign`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        contentType: normalized.contentType,
        fileSize: normalized.blob.size,
        filename: normalized.filename,
      }),
    },
  );
  const presignPayload = (await presignRes.json().catch(() => ({}))) as {
    uploadUrl?: string;
    r2Key?: string;
    error?: string;
  };
  if (!presignRes.ok || !presignPayload.uploadUrl || !presignPayload.r2Key) {
    throw new Error(
      presignPayload.error ?? "Unable to prepare file upload.",
    );
  }

  const putRes = await fetch(presignPayload.uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": normalized.contentType },
    body: normalized.blob,
  });
  if (!putRes.ok) {
    throw new Error("File upload to storage failed. Please try again.");
  }

  const confirmRes = await fetch(
    `/api/vault/${vaultId}/bookings/${bookingId}/attachments/confirm`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        r2Key: presignPayload.r2Key,
        filename: normalized.filename,
        fileHash,
        isPrimary,
      }),
    },
  );
  const confirmPayload = (await confirmRes.json().catch(() => ({}))) as {
    attachment?: VaultAttachment;
    error?: string;
  };
  if (!confirmRes.ok || !confirmPayload.attachment) {
    throw new Error(
      confirmPayload.error ?? "Unable to verify uploaded file.",
    );
  }

  return confirmPayload.attachment;
}
