"use client";

import { fetchLiveFxRates } from "@/lib/financeClientRates";
import {
  deleteFinanceSnapshot,
  deletePlanSnapshot,
  deleteTripPack,
  deleteVaultSnapshotAndBlobs,
  putFinanceSnapshotStrict,
  putPlanSnapshotStrict,
  putTripPackStrict,
  requestPersistentStorage,
  type TripPackRecord,
} from "@/lib/offline/db";
import {
  JSON_FETCH_TIMEOUT_MS,
  OfflinePackStepError,
  fetchJsonWithTimeout,
} from "@/lib/offline/fetchUtils";
import { cacheOfflineUrls, warmOfflineAppShell } from "@/lib/offline/registerSw";
import { saveVaultOffline } from "@/lib/offline/tripOffline";
import type { VaultDetail } from "@/lib/vault-types";
import type { AvailableOfflinePack } from "@/app/api/offline/packs/route";

export async function downloadTripPack(
  pack: AvailableOfflinePack | TripPackRecord,
  onProgress?: (label: string) => void,
): Promise<TripPackRecord> {
  let totalBytes = 0;
  let planDaysCount = pack.summary.planDays;
  let vaultBookingsCount = pack.summary.vaultBookings;
  let vaultFilesCount = pack.summary.vaultFiles;
  let financeCurrency = pack.summary.financeCurrency;

  // Fire-and-forget persistent storage hint (never await in download path)
  requestPersistentStorage();

  // 1. Download linked Plan snapshot
  if (pack.planId) {
    onProgress?.("Downloading itinerary...");
    let payload: { plan?: { title?: string }; days?: unknown[] };
    try {
      payload = await fetchJsonWithTimeout<{
        plan?: { title?: string };
        days?: unknown[];
      }>(
        `/api/plans/${pack.planId}`,
        { credentials: "include", cache: "no-store" },
        JSON_FETCH_TIMEOUT_MS,
      );
    } catch (err) {
      throw new OfflinePackStepError("Downloading itinerary", err);
    }

    if (payload.plan) {
      planDaysCount = Array.isArray(payload.days)
        ? payload.days.length
        : planDaysCount;
      onProgress?.("Saving itinerary to device...");
      try {
        await putPlanSnapshotStrict({
          scopeKey: `owner:${pack.planId}`,
          planId: pack.planId,
          mode: "owner",
          title: payload.plan.title ?? pack.title,
          savedAt: new Date().toISOString(),
          payload,
        });
      } catch (err) {
        throw new OfflinePackStepError("Saving itinerary to device", err);
      }
    }
  }

  // 2. Download linked Vault snapshot + all attachment Blobs
  if (pack.vaultId) {
    onProgress?.("Downloading bookings...");
    let detail: VaultDetail;
    try {
      detail = await fetchJsonWithTimeout<VaultDetail>(
        `/api/vault/${pack.vaultId}`,
        { credentials: "include", cache: "no-store" },
        JSON_FETCH_TIMEOUT_MS,
      );
    } catch (err) {
      throw new OfflinePackStepError("Downloading bookings", err);
    }

    if (detail?.id) {
      vaultBookingsCount = detail.bookings.length;
      try {
        const result = await saveVaultOffline({
          scopeKey: `owner:${pack.vaultId}`,
          vaultId: pack.vaultId,
          mode: "owner",
          title: detail.title,
          routeUrl: "/offline",
          payload: detail,
          bookings: detail.bookings,
          attachmentBaseUrl: "/api/vault/attachments",
          skipSwWarm: true,
          onProgress: (done, total) => {
            onProgress?.(
              total > 0
                ? `Downloading ${done}/${total} files...`
                : "Saving bookings to device...",
            );
          },
        });
        vaultFilesCount = result.attachmentCount;
        totalBytes += result.totalBytes;
      } catch (err) {
        throw new OfflinePackStepError("Saving bookings to device", err);
      }
    }
  }

  // 3. Download linked Expense Tracker snapshot
  if (pack.trackerId) {
    onProgress?.("Downloading expenses...");
    let payload: {
      tracker?: { title?: string; base_currency?: string };
    };
    try {
      payload = await fetchJsonWithTimeout<{
        tracker?: { title?: string; base_currency?: string };
      }>(
        `/api/finance/${pack.trackerId}`,
        { credentials: "include", cache: "no-store" },
        JSON_FETCH_TIMEOUT_MS,
      );
    } catch (err) {
      throw new OfflinePackStepError("Downloading expenses", err);
    }

    if (payload.tracker) {
      financeCurrency = payload.tracker.base_currency ?? financeCurrency;
      onProgress?.("Saving expenses to device...");
      try {
        await putFinanceSnapshotStrict({
          scopeKey: `owner:${pack.trackerId}`,
          trackerId: pack.trackerId,
          mode: "owner",
          title: payload.tracker.title ?? pack.title,
          savedAt: new Date().toISOString(),
          payload,
        });
      } catch (err) {
        throw new OfflinePackStepError("Saving expenses to device", err);
      }
    }
  }

  // 4. Refresh FX rates cache (best-effort, bounded) & warm /offline + its static JS/CSS chunks + pdf worker
  onProgress?.("Updating FX rates...");
  await fetchLiveFxRates(false).catch(() => null);
  await warmOfflineAppShell().catch(() => false);
  await cacheOfflineUrls(["/offline", "/pdf.worker.min.mjs"]).catch(() => false);

  const savedRecord: TripPackRecord = {
    packId: pack.packId,
    title: pack.title,
    subtitle: pack.subtitle,
    dateRange: pack.dateRange,
    savedAt: new Date().toISOString(),
    planId: pack.planId,
    vaultId: pack.vaultId,
    trackerId: pack.trackerId,
    summary: {
      ...(pack.planId ? { planDays: planDaysCount ?? 0 } : {}),
      ...(pack.vaultId
        ? {
            vaultBookings: vaultBookingsCount ?? 0,
            vaultFiles: vaultFilesCount ?? 0,
          }
        : {}),
      ...(pack.trackerId ? { financeCurrency } : {}),
    },
    totalBytes,
  };

  onProgress?.("Saving pack to device...");
  try {
    await putTripPackStrict(savedRecord);
  } catch (err) {
    throw new OfflinePackStepError("Saving pack to device", err);
  }

  return savedRecord;
}

export async function removeTripPack(pack: TripPackRecord): Promise<void> {
  await Promise.all([
    deleteTripPack(pack.packId),
    pack.planId ? deletePlanSnapshot(`owner:${pack.planId}`) : Promise.resolve(),
    pack.vaultId
      ? deleteVaultSnapshotAndBlobs(`owner:${pack.vaultId}`)
      : Promise.resolve(),
    pack.trackerId
      ? deleteFinanceSnapshot(`owner:${pack.trackerId}`)
      : Promise.resolve(),
  ]);
}
