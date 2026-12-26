import type { Metadata } from "next";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import UnifiedWorkspaceHeader from "@/components/UnifiedWorkspaceHeader";
import { DEMO_PLAN_DETAIL } from "@/lib/demoSamples";

export const metadata: Metadata = {
  title: "Sample Plan · hiplah",
  description:
    "Explore an interactive multi-day itinerary in hiplah Plan with Day Switcher, stays, transport, and map links.",
};

export default function DemoPlanPage() {
  return (
    <main className="plan-shell">
      <UnifiedWorkspaceHeader
        mode="sample"
        activeModule="plan"
        title={DEMO_PLAN_DETAIL.plan.title}
        country={DEMO_PLAN_DETAIL.plan.country}
        startDate={DEMO_PLAN_DETAIL.plan.start_date}
        endDate={DEMO_PLAN_DETAIL.plan.end_date}
        category="Trip"
      />
      <TripPlanOptionCView
        plan={DEMO_PLAN_DETAIL.plan}
        days={DEMO_PLAN_DETAIL.days}
        stops={DEMO_PLAN_DETAIL.stops}
        hero={false}
      />
    </main>
  );
}
