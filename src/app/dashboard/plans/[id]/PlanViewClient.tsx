"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useOnlineStatus } from "@/components/OfflineProvider";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import SaveOfflineControl, {
  type LinkedOfflineTarget,
} from "@/components/SaveOfflineControl";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import {
  deletePlanSnapshot,
  getPlanSnapshot,
  putPlanSnapshot,
  requestPersistentStorage,
} from "@/lib/offline/db";
import { cacheOfflineUrls, evictSwUrl } from "@/lib/offline/registerSw";
import {
  saveFinanceOfflineById,
  saveVaultOfflineById,
} from "@/lib/offline/tripOffline";
import { computePlanSyncDiff } from "@/lib/planSync";
import type { PlanDetail } from "@/lib/plan-types";
import type { AccountQuotaUsage } from "@/lib/quotas";

export default function PlanViewClient({
  planId,
  initialDayId,
  displayName,
  username,
  avatarUrl,
  email,
  quota,
}: {
  planId: string;
  initialDayId?: string;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  quota?: AccountQuotaUsage | null;
}) {
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState("");
  const online = useOnlineStatus();
  const planScopeKey = `owner:${planId}`;
  const planRouteUrl = `/dashboard/plans/${planId}`;
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);
  const [savingOffline, setSavingOffline] = useState(false);

  useEffect(() => {
    let active = true;
    void getPlanSnapshot<PlanDetail>(planScopeKey).then((snap) => {
      if (!active) return;
      if (snap) {
        setOfflineSavedAt(snap.savedAt);
        if (!navigator.onLine) {
          setDetail(snap.payload);
        }
      }
    });
    void fetch(`/api/plans/${planId}`)
      .then(async (response) => {
        const payload = (await response.json()) as PlanDetail & { error?: string };
        if (!response.ok || !payload.plan) {
          throw new Error(payload.error ?? "Unable to load this plan.");
        }
        if (active) setDetail(payload);
      })
      .catch(async (loadError) => {
        const snap = await getPlanSnapshot<PlanDetail>(planScopeKey);
        if (active && snap) {
          setDetail(snap.payload);
          setOfflineSavedAt(snap.savedAt);
          return;
        }
        if (active) {
          setError(
            loadError instanceof Error ? loadError.message : "Unable to load this plan.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [planId, planScopeKey]);

  // Quietly refresh offline plan snapshot if already saved offline
  useEffect(() => {
    if (!offlineSavedAt || !online || !detail) return;
    const nowIso = new Date().toISOString();
    void putPlanSnapshot({
      scopeKey: planScopeKey,
      planId,
      mode: "owner",
      title: detail.plan.title,
      savedAt: nowIso,
      payload: detail,
    });
  }, [detail, offlineSavedAt, online, planId, planScopeKey]);

  async function handleSavePlanOffline() {
    if (!detail || savingOffline || !online) return;
    setSavingOffline(true);
    try {
      const nowIso = new Date().toISOString();
      await putPlanSnapshot({
        scopeKey: planScopeKey,
        planId,
        mode: "owner",
        title: detail.plan.title,
        savedAt: nowIso,
        payload: detail,
      });
      await cacheOfflineUrls([planRouteUrl]);
      await requestPersistentStorage();
      setOfflineSavedAt(nowIso);
    } finally {
      setSavingOffline(false);
    }
  }

  async function handleRemovePlanOffline() {
    await deletePlanSnapshot(planScopeKey);
    await evictSwUrl(planRouteUrl);
    setOfflineSavedAt(null);
  }

  const linkedOfflineTargets = useMemo<LinkedOfflineTarget[]>(() => {
    const targets: LinkedOfflineTarget[] = [];
    if (detail?.linkedVault) {
      const vaultId = detail.linkedVault.id;
      targets.push({
        label: "Vault",
        onSave: () => saveVaultOfflineById(vaultId),
      });
    }
    if (detail?.linkedFinanceTracker) {
      const finId = detail.linkedFinanceTracker.id;
      targets.push({
        label: "Finance",
        onSave: () => saveFinanceOfflineById(finId),
      });
    }
    return targets;
  }, [detail]);

  const syncDiff = useMemo(
    () => (detail ? computePlanSyncDiff(detail.plan, detail.days) : null),
    [detail],
  );

  async function syncWithChapter() {
    if (syncing || !detail?.plan.chapter_id) return;
    setSyncing(true);
    setError("");
    setSyncStatus("");
    try {
      const response = await fetch(`/api/plans/${planId}/sync-chapter`, {
        method: "POST",
      });
      const payload = (await response.json()) as PlanDetail & {
        error?: string;
        updatedSubchapters?: number;
        createdSubchapters?: number;
        skippedAtCap?: number;
      };
      if (!response.ok || !payload.plan) {
        throw new Error(payload.error ?? "Unable to sync with chapter.");
      }
      setDetail(payload);
      const changed =
        (payload.updatedSubchapters ?? 0) +
        (payload.createdSubchapters ?? 0);
      setSyncStatus(
        changed > 0
          ? `Synced with chapter: ${payload.updatedSubchapters ?? 0} updated, ${payload.createdSubchapters ?? 0} created.${payload.skippedAtCap ? ` ${payload.skippedAtCap} skipped at the chapter limit.` : ""}`
          : "Chapter is already up to date.",
      );
    } catch (syncError) {
      setError(
        syncError instanceof Error
          ? syncError.message
          : "Unable to sync with chapter.",
      );
    } finally {
      setSyncing(false);
    }
  }

  return (
    <main className="plan-shell">
      <PlanDashboardHeader
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        email={email}
        quota={quota}
      />
      {detail ? (
        <>
          {syncDiff?.needsSync && (
            <div className="plan-view-sync-banner" role="status">
              <span>{syncDiff.summary}</span>
              <button
                type="button"
                disabled={syncing}
                onClick={() => void syncWithChapter()}
              >
                {syncing ? "Syncing..." : "Sync with Chapter"}
              </button>
            </div>
          )}
          {syncStatus && (
            <p className="plan-view-sync-status" role="status">
              {syncStatus}
            </p>
          )}
          {error && (
            <p className="plan-error" role="alert">
              {error}
            </p>
          )}
          {!online && (
            <div className="offline-status-banner" role="status" style={{ maxWidth: 1160, margin: "0 auto 14px" }}>
              <div className="offline-status-banner-copy">
                Offline mode
                {offlineSavedAt
                  ? ` · Saved ${new Date(offlineSavedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`
                  : ""}{" "}
                · Viewing saved itinerary
              </div>
            </div>
          )}
          <TripPlanOptionCView
            plan={detail.plan}
            days={detail.days}
            stops={detail.stops}
            initialDayId={initialDayId}
            editHref={
              online
                ? initialDayId
                  ? `/dashboard/plans/${planId}/edit?day=${initialDayId}`
                  : `/dashboard/plans/${planId}/edit`
                : undefined
            }
            chapterHref={
              online && detail.plan.linked_chapter
                ? `/dashboard/chapters/${detail.plan.linked_chapter.id}`
                : undefined
            }
            heroActions={
              <>
                <SaveOfflineControl
                  savedAt={offlineSavedAt}
                  online={online}
                  saving={savingOffline}
                  onSave={handleSavePlanOffline}
                  onRemove={handleRemovePlanOffline}
                  linkedTargets={linkedOfflineTargets}
                />
                {online && detail.linkedFinanceTracker && (
                  <Link
                    href={`/dashboard/finance/${detail.linkedFinanceTracker.id}`}
                  >
                    Open Finance ↗
                  </Link>
                )}
                {detail.linkedVault && (
                  <Link href={`/dashboard/vault/${detail.linkedVault.id}`}>
                    Open Vault ↗
                  </Link>
                )}
              </>
            }
            backLink={{ href: "/dashboard/plans", label: "← Plans" }}
          />
        </>
      ) : (
        <section className="plan-loading-state">
          <p>{error || "Opening your plan..."}</p>
          {error && <Link href="/dashboard/plans">Back to all plans</Link>}
        </section>
      )}
    </main>
  );
}
