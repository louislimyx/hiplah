"use client";

import {
  deleteVaultBlob,
  deleteVaultSnapshotAndBlobs,
  isOfflineCacheableMediaMime,
  listVaultBlobsForScope,
  putFinanceSnapshot,
  putPlanSnapshot,
  putVaultBlobStrict,
  putVaultSnapshotStrict,
  requestPersistentStorage,
  type OfflineMode,
} from "@/lib/offline/db";
import {
  BINARY_FETCH_TIMEOUT_MS,
  JSON_FETCH_TIMEOUT_MS,
  fetchJsonWithTimeout,
  fetchWithTimeout,
} from "@/lib/offline/fetchUtils";
import { cacheOfflineUrls, evictSwUrl } from "@/lib/offline/registerSw";
import type { VaultBooking } from "@/lib/vault-types";

export async function saveVaultOffline(params: {
  scopeKey: string;
  vaultId: string;
  mode: OfflineMode;
  title: string;
  routeUrl: string;
  payload: unknown;
  bookings: VaultBooking[];
  attachmentBaseUrl: string;
  skipSwWarm?: boolean;
  onProgress?: (done: number, total: number) => void;
}): Promise<{ attachmentCount: number; totalBytes: number; failedCount: number }> {
  const {
    scopeKey,
    vaultId,
    mode,
    title,
    routeUrl,
    payload,
    bookings,
    attachmentBaseUrl,
    skipSwWarm = false,
    onProgress,
  } = params;

  const allAttachments = bookings.flatMap((b) => b.attachments);
  const existingBlobs = await listVaultBlobsForScope(scopeKey);
  const existingById = new Map(existingBlobs.map((b) => [b.attachmentId, b]));
  const activeIds = new Set(allAttachments.map((a) => a.id));

  // Prune blobs that no longer exist on the vault
  for (const oldBlob of existingBlobs) {
    if (!activeIds.has(oldBlob.attachmentId)) {
      await deleteVaultBlob(scopeKey, oldBlob.attachmentId);
    }
  }

  let done = 0;
  let totalBytes = 0;
  let failedCount = 0;
  const total = allAttachments.length;
  onProgress?.(0, total);

  for (const att of allAttachments) {
    if (!isOfflineCacheableMediaMime(att.mime_type)) {
      done += 1;
      onProgress?.(done, total);
      continue;
    }
    const cached = existingById.get(att.id);
    if (cached && cached.sizeBytes === att.file_size_bytes) {
      totalBytes += cached.sizeBytes;
      done += 1;
      onProgress?.(done, total);
      continue;
    }

    try {
      const res = await fetchWithTimeout(
        `${attachmentBaseUrl}/${att.id}/file`,
        {
          credentials: "include",
          cache: "no-store",
        },
        BINARY_FETCH_TIMEOUT_MS,
      );
      if (!res.ok) {
        failedCount += 1;
      } else {
        const blob = await res.blob();
        await putVaultBlobStrict({
          blobKey: `${scopeKey}:${att.id}`,
          scopeKey,
          attachmentId: att.id,
          filename: att.original_filename,
          mimeType: att.mime_type,
          sizeBytes: blob.size || att.file_size_bytes,
          blob,
          savedAt: new Date().toISOString(),
        });
        totalBytes += blob.size || att.file_size_bytes;
      }
    } catch {
      failedCount += 1;
    }
    done += 1;
    onProgress?.(done, total);
  }

  const finalBlobs = await listVaultBlobsForScope(scopeKey);
  const storedBytes = finalBlobs.reduce((sum, b) => sum + b.sizeBytes, 0);

  await putVaultSnapshotStrict({
    scopeKey,
    vaultId,
    mode,
    title,
    savedAt: new Date().toISOString(),
    payload,
    attachmentCount: finalBlobs.length,
    totalBytes: storedBytes || totalBytes,
  });

  if (!skipSwWarm) {
    await cacheOfflineUrls([routeUrl]).catch(() => false);
  }
  requestPersistentStorage();

  return {
    attachmentCount: finalBlobs.length,
    totalBytes: storedBytes || totalBytes,
    failedCount,
  };
}

export async function removeVaultOffline(scopeKey: string, routeUrl: string) {
  await deleteVaultSnapshotAndBlobs(scopeKey);
  await evictSwUrl(routeUrl);
}

export async function savePlanOfflineById(planId: string): Promise<boolean> {
  try {
    const payload = await fetchJsonWithTimeout<{ plan?: { title?: string } }>(
      `/api/plans/${planId}`,
      { credentials: "include", cache: "no-store" },
      JSON_FETCH_TIMEOUT_MS,
    );
    if (!payload.plan) return false;
    await putPlanSnapshot({
      scopeKey: `owner:${planId}`,
      planId,
      mode: "owner",
      title: payload.plan.title ?? "Plan",
      savedAt: new Date().toISOString(),
      payload,
    });
    await cacheOfflineUrls([`/dashboard/plans/${planId}`]).catch(() => false);
    requestPersistentStorage();
    return true;
  } catch {
    return false;
  }
}

export async function saveFinanceOfflineById(
  trackerId: string,
): Promise<boolean> {
  try {
    const payload = await fetchJsonWithTimeout<{ tracker?: { title?: string } }>(
      `/api/finance/${trackerId}`,
      { credentials: "include", cache: "no-store" },
      JSON_FETCH_TIMEOUT_MS,
    );
    if (!payload.tracker) return false;
    await putFinanceSnapshot({
      scopeKey: `owner:${trackerId}`,
      trackerId,
      mode: "owner",
      title: payload.tracker.title ?? "Expense Tracker",
      savedAt: new Date().toISOString(),
      payload,
    });
    await cacheOfflineUrls([
      `/dashboard/finance/${trackerId}`,
      "/dashboard/finance",
    ]).catch(() => false);
    requestPersistentStorage();
    return true;
  } catch {
    return false;
  }
}

export async function saveVaultOfflineById(vaultId: string): Promise<boolean> {
  try {
    const payload = await fetchJsonWithTimeout<{
      id?: string;
      title?: string;
      bookings?: VaultBooking[];
    }>(
      `/api/vault/${vaultId}`,
      { credentials: "include", cache: "no-store" },
      JSON_FETCH_TIMEOUT_MS,
    );
    if (!payload.id) return false;
    await saveVaultOffline({
      scopeKey: `owner:${vaultId}`,
      vaultId,
      mode: "owner",
      title: payload.title ?? "Vault",
      routeUrl: `/dashboard/vault/${vaultId}`,
      payload,
      bookings: payload.bookings ?? [],
      attachmentBaseUrl: "/api/vault/attachments",
    });
    return true;
  } catch {
    return false;
  }
}
