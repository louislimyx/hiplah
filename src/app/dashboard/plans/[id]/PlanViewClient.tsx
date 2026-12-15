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

  return (
    <main className="plan-shell">
      <PlanDashboardHeader
        displayName={displayName}
        username={username}
        avatarUrl={avatarUrl}
        email={email}
      />
      {detail ? (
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
        />
      ) : (
        <section className="plan-loading-state">
          <p>{error || "Opening your plan..."}</p>
          {error && <Link href="/dashboard/plans">Back to all plans</Link>}
        </section>
      )}
    </main>
  );
}
