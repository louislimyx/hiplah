import type { Metadata } from "next";
import DemoPreviewBar from "@/components/DemoPreviewBar";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import { DEMO_PLAN_DETAIL } from "@/lib/demoSamples";

export const metadata: Metadata = {
  title: "Sample Plan · hiplah",
  description:
    "Explore an interactive multi-day itinerary in hiplah Plan with Day Switcher, stays, transport, and map links.",
};

export default function DemoPlanPage() {
  return (
    <div className="demo-suite-page">
      <DemoPreviewBar active="plan" />
      <main className="plan-shell demo-suite-shell">
        <TripPlanOptionCView
          plan={DEMO_PLAN_DETAIL.plan}
          days={DEMO_PLAN_DETAIL.days}
          stops={DEMO_PLAN_DETAIL.stops}
        />
      </main>
    </div>
  );
}
