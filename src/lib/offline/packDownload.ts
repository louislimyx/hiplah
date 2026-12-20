"use client";

import { fetchLiveFxRates } from "@/lib/financeClientRates";
import {
  deleteFinanceSnapshot,
  deletePlanSnapshot,
  deleteTripPack,
  deleteVaultSnapshotAndBlobs,
  putFinanceSnapshot,
  putPlanSnapshot,
  putTripPack,
  requestPersistentStorage,
  type TripPackRecord,
} from "@/lib/offline/db";
import { cacheOfflineUrls } from "@/lib/offline/registerSw";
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

  // 1. Download linked Plan snapshot
  if (pack.planId) {
    onProgress?.("Downloading itinerary...");
    const res = await fetch(`/api/plans/${pack.planId}`, {
      credentials: "include",
      cache: "no-store",
    });
    if (res.ok) {
      const payload = (await res.json()) as {
        plan?: { title?: string };
        days?: unknown[];
      };
      if (payload.plan) {
        planDaysCount = Array.isArray(payload.days)
          ? payload.days.length
          : planDaysCount;
        await putPlanSnapshot({
          scopeKey: `owner:${pack.planId}`,
          planId: pack.planId,
          mode: "owner",
          title: payload.plan.title ?? pack.title,
          savedAt: new Date().toISOString(),
          payload,
        });
      }
    }
  }

  // 2. Download linked Vault snapshot + all attachment Blobs
  if (pack.vaultId) {
    onProgress?.("Downloading bookings...");
    const res = await fetch(`/api/vault/${pack.vaultId}`, {
      credentials: "include",
      cache: "no-store",
    });
    if (res.ok) {
      const detail = (await res.json()) as VaultDetail;
      if (detail?.id) {
        vaultBookingsCount = detail.bookings.length;
        const result = await saveVaultOffline({
          scopeKey: `owner:${pack.vaultId}`,
          vaultId: pack.vaultId,
          mode: "owner",
          title: detail.title,
          routeUrl: "/offline",
          payload: detail,
          bookings: detail.bookings,
          attachmentBaseUrl: "/api/vault/attachments",
          onProgress: (done, total) => {
            onProgress?.(
              total > 0
                ? `Downloading ${done}/${total} files...`
                : "Saving bookings...",
            );
          },
        });
        vaultFilesCount = result.attachmentCount;
        totalBytes += result.totalBytes;
      }
    }
  }

  // 3. Download linked Expense Tracker snapshot
  if (pack.trackerId) {
    onProgress?.("Downloading expenses...");
    const res = await fetch(`/api/finance/${pack.trackerId}`, {
      credentials: "include",
      cache: "no-store",
    });
    if (res.ok) {
      const payload = (await res.json()) as {
        tracker?: { title?: string; base_currency?: string };
      };
      if (payload.tracker) {
        financeCurrency = payload.tracker.base_currency ?? financeCurrency;
        await putFinanceSnapshot({
          scopeKey: `owner:${pack.trackerId}`,
          trackerId: pack.trackerId,
          mode: "owner",
          title: payload.tracker.title ?? pack.title,
          savedAt: new Date().toISOString(),
          payload,
        });
      }
    }
  }

  // 4. Refresh FX rates cache & warm /offline + pdf.worker.min.mjs
  onProgress?.("Updating FX rates...");
  await fetchLiveFxRates(false);
  await cacheOfflineUrls(["/offline", "/pdf.worker.min.mjs"]);
  await requestPersistentStorage();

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

  await putTripPack(savedRecord);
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
