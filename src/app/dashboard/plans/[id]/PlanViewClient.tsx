"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import type { PlanDetail } from "@/lib/plan-types";

export default function PlanViewClient({
  planId,
  displayName,
  username,
  avatarUrl,
  email,
}: {
  planId: string;
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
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
      />
      {detail ? (
        <>
          <TripPlanOptionCView
            plan={detail.plan}
            days={detail.days}
            stops={detail.stops}
            editHref={`/dashboard/plans/${planId}/edit`}
            chapterHref={
              detail.plan.linked_chapter
                ? `/dashboard/chapters/${detail.plan.linked_chapter.id}`
                : undefined
            }
            backLink={{ href: "/dashboard/plans", label: "← Plans" }}
            heroActions={
              detail.plan.chapter_id ? (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void syncWithChapter()}
                >
                  {syncing ? "Syncing..." : "Sync with Chapter"}
                </button>
              ) : null
            }
          />
          {syncStatus && (
            <p className="plan-view-sync-status" role="status">{syncStatus}</p>
          )}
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
