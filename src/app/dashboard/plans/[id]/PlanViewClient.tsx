"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useOnlineStatus } from "@/components/OfflineProvider";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import UnifiedWorkspaceHeader from "@/components/UnifiedWorkspaceHeader";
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
  const router = useRouter();
  const [detail, setDetail] = useState<PlanDetail | null>(null);
  const [error, setError] = useState("");
  const [syncing, setSyncing] = useState(false);
  const [syncStatus, setSyncStatus] = useState("");
  const online = useOnlineStatus();

  useEffect(() => {
    let active = true;
    void fetch(`/api/plans/${planId}`)
      .then(async (response) => {
        const payload = (await response.json()) as PlanDetail & { error?: string };
        if (!response.ok || !payload.plan) {
          throw new Error(payload.error ?? "Unable to load this plan.");
        }
        if (active) setDetail(payload);
      })
      .catch((loadError) => {
        if (active) {
          setError(
            loadError instanceof Error ? loadError.message : "Unable to load this plan.",
          );
        }
      });
    return () => {
      active = false;
    };
  }, [planId]);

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
          <UnifiedWorkspaceHeader
            activeModule="plan"
            title={detail.plan.title}
            country={detail.plan.country}
            startDate={detail.plan.start_date}
            endDate={detail.plan.end_date}
            category={detail.plan.linked_chapter?.category ?? null}
            links={{
              chapterId:
                detail.plan.chapter_id ?? detail.plan.linked_chapter?.id ?? null,
              planId: detail.plan.id,
              vaultId: detail.linkedVault?.id ?? null,
              trackerId: detail.linkedFinanceTracker?.id ?? null,
            }}
            ownerDisplayName={displayName}
            onShare={
              online
                ? () =>
                    router.push(`/dashboard/plans/${planId}/edit?tab=settings`)
                : undefined
            }
            extraActions={
              online ? (
                <Link
                  className="plan-view-link-button"
                  href={
                    initialDayId
                      ? `/dashboard/plans/${planId}/edit?day=${initialDayId}`
                      : `/dashboard/plans/${planId}/edit`
                  }
                >
                  Edit Plan
                </Link>
              ) : undefined
            }
          />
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
                Offline mode · Open <Link href="/offline">Offline Packs</Link> to read downloaded trips
              </div>
            </div>
          )}
          <TripPlanOptionCView
            plan={detail.plan}
            days={detail.days}
            stops={detail.stops}
            initialDayId={initialDayId}
            hero={false}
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
