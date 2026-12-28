"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useOnlineStatus } from "@/components/OfflineProvider";
import PlanDashboardHeader from "@/components/PlanDashboardHeader";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import UnifiedWorkspaceHeader from "@/components/UnifiedWorkspaceHeader";
import { computePlanSyncDiff } from "@/lib/planSync";
import {
  collectDayMissingStopTargets,
  collectOverviewMissingStayTargets,
  resolveMissingPinCoords,
  type MissingPinTarget,
} from "@/lib/planMaps";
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
  const [activeDayId, setActiveDayId] = useState(initialDayId ?? "");
  const [autoPinScope, setAutoPinScope] = useState<"overview" | "day" | null>(
    null,
  );
  const [autoPinProgress, setAutoPinProgress] = useState("");
  const [overviewPinNotice, setOverviewPinNotice] = useState("");
  const [dayPinNotices, setDayPinNotices] = useState<Record<string, string>>(
    {},
  );
  const [unmatchedFingerprints, setUnmatchedFingerprints] = useState<
    Record<string, string>
  >({});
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

  const activeDay = useMemo(() => {
    if (!detail) return null;
    return (
      detail.days.find((d) => d.id === activeDayId) ?? detail.days[0] ?? null
    );
  }, [detail, activeDayId]);

  const overviewStayTargets = useMemo(
    () =>
      detail
        ? collectOverviewMissingStayTargets(detail.plan.country, detail.days)
        : [],
    [detail],
  );

  const freshOverviewTargets = useMemo(
    () =>
      overviewStayTargets.filter(
        (target) => unmatchedFingerprints[target.id] !== target.fingerprint,
      ),
    [overviewStayTargets, unmatchedFingerprints],
  );

  const retryOverviewTargets = useMemo(
    () =>
      overviewStayTargets.filter(
        (target) => unmatchedFingerprints[target.id] === target.fingerprint,
      ),
    [overviewStayTargets, unmatchedFingerprints],
  );

  const dayStopTargets = useMemo(
    () =>
      detail && activeDay
        ? collectDayMissingStopTargets(
            detail.plan.country,
            activeDay,
            detail.stops,
          )
        : [],
    [detail, activeDay],
  );

  const freshDayTargets = useMemo(
    () =>
      dayStopTargets.filter(
        (target) => unmatchedFingerprints[target.id] !== target.fingerprint,
      ),
    [dayStopTargets, unmatchedFingerprints],
  );

  const retryDayTargets = useMemo(
    () =>
      dayStopTargets.filter(
        (target) => unmatchedFingerprints[target.id] === target.fingerprint,
      ),
    [dayStopTargets, unmatchedFingerprints],
  );

  async function autoPinLocations(
    scope: "overview" | "day",
    targetsToRun: MissingPinTarget[],
    scopeDayId?: string,
  ) {
    if (autoPinScope !== null || !detail || targetsToRun.length === 0 || !online) {
      return;
    }
    setAutoPinScope(scope);
    setError("");
    if (scope === "overview") {
      setOverviewPinNotice("");
    } else if (scopeDayId) {
      setDayPinNotices((prev) => ({ ...prev, [scopeDayId]: "" }));
    }

    const total = targetsToRun.length;
    let pinned = 0;
    const failedLabels: string[] = [];
    const nextUnmatched: Record<string, string> = { ...unmatchedFingerprints };

    try {
      for (let i = 0; i < total; i += 1) {
        const target = targetsToRun[i];
        setAutoPinProgress(`Pinning ${i + 1} of ${total}...`);
        const coords = await resolveMissingPinCoords(target);
        if (coords) {
          const endpoint =
            target.kind === "stay"
              ? `/api/plans/${planId}/days/${target.dayId}`
              : `/api/plans/${planId}/stops/${target.stopId}`;
          const body =
            target.kind === "stay"
              ? { stay_latitude: coords.lat, stay_longitude: coords.lng }
              : { latitude: coords.lat, longitude: coords.lng };
          const res = await fetch(endpoint, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          if (res.ok) {
            pinned += 1;
            delete nextUnmatched[target.id];
            setDetail((current) => {
              if (!current) return current;
              if (target.kind === "stay") {
                return {
                  ...current,
                  days: current.days.map((d) =>
                    d.id === target.dayId
                      ? { ...d, stay_latitude: coords.lat, stay_longitude: coords.lng }
                      : d,
                  ),
                };
              }
              return {
                ...current,
                stops: current.stops.map((s) =>
                  s.id === target.stopId
                    ? { ...s, latitude: coords.lat, longitude: coords.lng }
                    : s,
                ),
              };
            });
          } else {
            failedLabels.push(target.label);
            nextUnmatched[target.id] = target.fingerprint;
          }
        } else {
          failedLabels.push(target.label);
          nextUnmatched[target.id] = target.fingerprint;
        }
        if (i < total - 1) {
          await new Promise((resolve) => window.setTimeout(resolve, 220));
        }
      }

      setUnmatchedFingerprints(nextUnmatched);

      const refreshed = await fetch(`/api/plans/${planId}`);
      if (refreshed.ok) {
        const payload = (await refreshed.json()) as PlanDetail;
        if (payload.plan) setDetail(payload);
      }

      let message: string;
      if (failedLabels.length === 0) {
        message = `Pinned ${pinned} ${pinned === 1 ? "location" : "locations"}.`;
      } else {
        const preview = failedLabels.slice(0, 3).join(", ");
        const extra =
          failedLabels.length > 3 ? ` (+${failedLabels.length - 3} more)` : "";
        message =
          pinned > 0
            ? `Pinned ${pinned} of ${total} · ${failedLabels.length} could not be auto-found (paste a Google Maps link in Edit): ${preview}${extra}`
            : `0 of ${total} could be auto-found (paste a Google Maps link in Edit): ${preview}${extra}`;
      }

      if (scope === "overview") {
        setOverviewPinNotice(message);
      } else if (scopeDayId) {
        setDayPinNotices((prev) => ({ ...prev, [scopeDayId]: message }));
      }
    } catch (pinError) {
      setError(
        pinError instanceof Error
          ? pinError.message
          : "Unable to auto-pin locations right now.",
      );
    } finally {
      setAutoPinScope(null);
      setAutoPinProgress("");
    }
  }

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
            profileDisplayName={displayName}
            profileUsername={username}
            profileAvatarUrl={avatarUrl}
            profileEmail={email}
            profileQuota={quota}
            extraActions={
              online ? (
                <Link
                  className="unified-ws-edit-btn"
                  href={
                    initialDayId
                      ? `/dashboard/plans/${planId}/edit?day=${initialDayId}`
                      : `/dashboard/plans/${planId}/edit`
                  }
                >
                  Edit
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
            onActiveDayChange={setActiveDayId}
            overviewMapHeaderAction={
              online &&
              (freshOverviewTargets.length > 0 ||
                retryOverviewTargets.length > 0 ||
                autoPinScope === "overview") ? (
                <button
                  type="button"
                  className={
                    freshOverviewTargets.length > 0 || autoPinScope === "overview"
                      ? "plan-autopin-btn"
                      : "plan-autopin-btn is-retry"
                  }
                  disabled={autoPinScope !== null}
                  onClick={() =>
                    void autoPinLocations(
                      "overview",
                      freshOverviewTargets.length > 0
                        ? freshOverviewTargets
                        : retryOverviewTargets,
                    )
                  }
                >
                  {autoPinScope === "overview"
                    ? autoPinProgress || "Pinning..."
                    : freshOverviewTargets.length > 0
                      ? `Auto-pin stays (${freshOverviewTargets.length})`
                      : `Retry stays (${retryOverviewTargets.length})`}
                </button>
              ) : undefined
            }
            overviewMapHeaderNotice={overviewPinNotice || undefined}
            dayMapHeaderAction={
              online &&
              activeDay &&
              (freshDayTargets.length > 0 ||
                retryDayTargets.length > 0 ||
                autoPinScope === "day") ? (
                <button
                  type="button"
                  className={
                    freshDayTargets.length > 0 || autoPinScope === "day"
                      ? "plan-autopin-btn"
                      : "plan-autopin-btn is-retry"
                  }
                  disabled={autoPinScope !== null}
                  onClick={() =>
                    void autoPinLocations(
                      "day",
                      freshDayTargets.length > 0
                        ? freshDayTargets
                        : retryDayTargets,
                      activeDay.id,
                    )
                  }
                >
                  {autoPinScope === "day"
                    ? autoPinProgress || "Pinning..."
                    : freshDayTargets.length > 0
                      ? `Auto-pin Day ${activeDay.day_number} (${freshDayTargets.length})`
                      : `Retry Day ${activeDay.day_number} (${retryDayTargets.length})`}
                </button>
              ) : undefined
            }
            dayMapHeaderNotice={
              (activeDay && dayPinNotices[activeDay.id]) || undefined
            }
          />
        </>
      ) : (
        <>
          <PlanDashboardHeader
            displayName={displayName}
            username={username}
            avatarUrl={avatarUrl}
            email={email}
            quota={quota}
          />
          <section className="plan-loading-state">
            <p>{error || "Opening your plan..."}</p>
            {error && <Link href="/dashboard">Back to Home</Link>}
          </section>
        </>
      )}
    </main>
  );
}
