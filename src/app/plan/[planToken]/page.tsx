import type { Metadata } from "next";
import { Suspense } from "react";
import PlanCompanion from "@/components/PlanCompanion";

export const metadata: Metadata = {
  title: "Shared Plan",
  description: "Private companion itinerary on hiplah.",
  robots: { index: false, follow: false },
};

export default function PlanCompanionPage({
  params,
}: {
  params: Promise<{ planToken: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening plan...</main>}>
      <PlanCompanionContent params={params} />
    </Suspense>
  );
}

async function PlanCompanionContent({
  params,
}: {
  params: Promise<{ planToken: string }>;
}) {
  const { planToken } = await params;
  return <PlanCompanion planToken={planToken} />;
}
