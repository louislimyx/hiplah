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

// Per-scope monotonic epoch guard (R7) so concurrent removals or newer saves
// prevent an older in-flight write from resurrecting stale offline data.
const scopeWriteEpoch = new Map<string, number>();

function nextScopeEpoch(scopeKey: string): number {
  const next = (scopeWriteEpoch.get(scopeKey) ?? 0) + 1;
  scopeWriteEpoch.set(scopeKey, next);
  return next;
}

function isCurrentScopeEpoch(scopeKey: string, epoch: number): boolean {
  return scopeWriteEpoch.get(scopeKey) === epoch;
}

const MAX_CONCURRENT_ATTACHMENT_FETCHES = 3;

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

  const epoch = nextScopeEpoch(scopeKey);
  const allAttachments = bookings.flatMap((b) => b.attachments);
  const existingBlobs = await listVaultBlobsForScope(scopeKey);
  if (!isCurrentScopeEpoch(scopeKey, epoch)) {
    return { attachmentCount: 0, totalBytes: 0, failedCount: 0 };
  }
  const existingById = new Map(existingBlobs.map((b) => [b.attachmentId, b]));
  const activeIds = new Set(allAttachments.map((a) => a.id));

  // Prune blobs that no longer exist on the vault
  await Promise.all(
    existingBlobs
      .filter((oldBlob) => !activeIds.has(oldBlob.attachmentId))
      .map((oldBlob) => deleteVaultBlob(scopeKey, oldBlob.attachmentId)),
  );
  if (!isCurrentScopeEpoch(scopeKey, epoch)) {
    return { attachmentCount: 0, totalBytes: 0, failedCount: 0 };
  }

  let done = 0;
  let storedCount = 0;
  let storedBytes = 0;
  let failedCount = 0;
  const total = allAttachments.length;
  onProgress?.(0, total);

  let cursor = 0;
  async function worker() {
    while (cursor < allAttachments.length) {
      if (!isCurrentScopeEpoch(scopeKey, epoch)) return;
      const att = allAttachments[cursor];
      cursor += 1;

      if (!isOfflineCacheableMediaMime(att.mime_type)) {
        done += 1;
        onProgress?.(done, total);
        continue;
      }

      const cached = existingById.get(att.id);
      const hashMatches = !att.file_hash || cached?.fileHash === att.file_hash;
      if (cached && cached.sizeBytes === att.file_size_bytes && hashMatches) {
        storedCount += 1;
        storedBytes += cached.sizeBytes;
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
        if (!isCurrentScopeEpoch(scopeKey, epoch)) return;
        if (!res.ok) {
          failedCount += 1;
        } else {
          const blob = await res.blob();
          if (!isCurrentScopeEpoch(scopeKey, epoch)) return;
          const bytes = blob.size || att.file_size_bytes;
          await putVaultBlobStrict({
            blobKey: `${scopeKey}:${att.id}`,
            scopeKey,
            attachmentId: att.id,
            filename: att.original_filename,
            mimeType: att.mime_type,
            sizeBytes: bytes,
            fileHash: att.file_hash ?? null,
            blob,
            savedAt: new Date().toISOString(),
          });
          storedCount += 1;
          storedBytes += bytes;
        }
      } catch {
        failedCount += 1;
      }
      done += 1;
      onProgress?.(done, total);
    }
  }

  const workerCount = Math.min(
    MAX_CONCURRENT_ATTACHMENT_FETCHES,
    allAttachments.length,
  );
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (!isCurrentScopeEpoch(scopeKey, epoch)) {
    return { attachmentCount: 0, totalBytes: 0, failedCount: 0 };
  }

  await putVaultSnapshotStrict({
    scopeKey,
    vaultId,
    mode,
    title,
    savedAt: new Date().toISOString(),
    payload,
    attachmentCount: storedCount,
    totalBytes: storedBytes,
  });

  if (!skipSwWarm && isCurrentScopeEpoch(scopeKey, epoch)) {
    await cacheOfflineUrls([routeUrl]).catch(() => false);
  }
  requestPersistentStorage();

  return {
    attachmentCount: storedCount,
    totalBytes: storedBytes,
    failedCount,
  };
}

export async function removeVaultOffline(scopeKey: string, routeUrl: string) {
  nextScopeEpoch(scopeKey);
  await deleteVaultSnapshotAndBlobs(scopeKey);
  await evictSwUrl(routeUrl);
}

export async function savePlanOfflineById(planId: string): Promise<boolean> {
  const scopeKey = `owner:${planId}`;
  const epoch = nextScopeEpoch(scopeKey);
  try {
    const payload = await fetchJsonWithTimeout<{ plan?: { title?: string } }>(
      `/api/plans/${planId}`,
      { credentials: "include", cache: "no-store" },
      JSON_FETCH_TIMEOUT_MS,
    );
    if (!payload.plan || !isCurrentScopeEpoch(scopeKey, epoch)) return false;
    await putPlanSnapshot({
      scopeKey,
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
  const scopeKey = `owner:${trackerId}`;
  const epoch = nextScopeEpoch(scopeKey);
  try {
    const payload = await fetchJsonWithTimeout<{ tracker?: { title?: string } }>(
      `/api/finance/${trackerId}`,
      { credentials: "include", cache: "no-store" },
      JSON_FETCH_TIMEOUT_MS,
    );
    if (!payload.tracker || !isCurrentScopeEpoch(scopeKey, epoch)) return false;
    await putFinanceSnapshot({
      scopeKey,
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
