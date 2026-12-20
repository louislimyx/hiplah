"use client";

import {
  deleteVaultBlob,
  deleteVaultSnapshotAndBlobs,
  listVaultBlobsForScope,
  putFinanceSnapshot,
  putPlanSnapshot,
  putVaultBlob,
  putVaultSnapshot,
  requestPersistentStorage,
  type OfflineMode,
} from "@/lib/offline/db";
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
    const cached = existingById.get(att.id);
    if (cached && cached.sizeBytes === att.file_size_bytes) {
      totalBytes += cached.sizeBytes;
      done += 1;
      onProgress?.(done, total);
      continue;
    }

    try {
      const res = await fetch(`${attachmentBaseUrl}/${att.id}/file`, {
        credentials: "include",
        cache: "no-store",
      });
      if (!res.ok) {
        failedCount += 1;
      } else {
        const blob = await res.blob();
        const saved = await putVaultBlob({
          blobKey: `${scopeKey}:${att.id}`,
          scopeKey,
          attachmentId: att.id,
          filename: att.original_filename,
          mimeType: att.mime_type,
          sizeBytes: blob.size || att.file_size_bytes,
          blob,
          savedAt: new Date().toISOString(),
        });
        if (saved) {
          totalBytes += blob.size || att.file_size_bytes;
        } else {
          failedCount += 1;
        }
      }
    } catch {
      failedCount += 1;
    }
    done += 1;
    onProgress?.(done, total);
  }

  const finalBlobs = await listVaultBlobsForScope(scopeKey);
  const storedBytes = finalBlobs.reduce((sum, b) => sum + b.sizeBytes, 0);

  await putVaultSnapshot({
    scopeKey,
    vaultId,
    mode,
    title,
    savedAt: new Date().toISOString(),
    payload,
    attachmentCount: finalBlobs.length,
    totalBytes: storedBytes || totalBytes,
  });

  await cacheOfflineUrls([routeUrl]);
  await requestPersistentStorage();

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
    const res = await fetch(`/api/plans/${planId}`, { credentials: "include" });
    if (!res.ok) return false;
    const payload = (await res.json()) as { plan?: { title?: string } };
    if (!payload.plan) return false;
    await putPlanSnapshot({
      scopeKey: `owner:${planId}`,
      planId,
      mode: "owner",
      title: payload.plan.title ?? "Plan",
      savedAt: new Date().toISOString(),
      payload,
    });
    await cacheOfflineUrls([`/dashboard/plans/${planId}`]);
    await requestPersistentStorage();
    return true;
  } catch {
    return false;
  }
}

export async function saveFinanceOfflineById(
  trackerId: string,
): Promise<boolean> {
  try {
    const res = await fetch(`/api/finance/${trackerId}`, {
      credentials: "include",
    });
    if (!res.ok) return false;
    const payload = (await res.json()) as { tracker?: { title?: string } };
    if (!payload.tracker) return false;
    await putFinanceSnapshot({
      scopeKey: `owner:${trackerId}`,
      trackerId,
      mode: "owner",
      title: payload.tracker.title ?? "Expense Tracker",
      savedAt: new Date().toISOString(),
      payload,
    });
    await cacheOfflineUrls([`/dashboard/finance/${trackerId}`, "/dashboard/finance"]);
    await requestPersistentStorage();
    return true;
  } catch {
    return false;
  }
}

export async function saveVaultOfflineById(vaultId: string): Promise<boolean> {
  try {
    const res = await fetch(`/api/vault/${vaultId}`, { credentials: "include" });
    if (!res.ok) return false;
    const payload = (await res.json()) as {
      id?: string;
      title?: string;
      bookings?: VaultBooking[];
    };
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
