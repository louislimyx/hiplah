"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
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
          <TripPlanOptionCView
            plan={detail.plan}
            days={detail.days}
            stops={detail.stops}
            initialDayId={initialDayId}
            editHref={
              initialDayId
                ? `/dashboard/plans/${planId}/edit?day=${initialDayId}`
                : `/dashboard/plans/${planId}/edit`
            }
            chapterHref={
              detail.plan.linked_chapter
                ? `/dashboard/chapters/${detail.plan.linked_chapter.id}`
                : undefined
            }
            heroActions={
              detail.linkedFinanceTracker ? (
                <Link
                  href={`/dashboard/finance/${detail.linkedFinanceTracker.id}`}
                >
                  Open Finance ↗
                </Link>
              ) : undefined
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
