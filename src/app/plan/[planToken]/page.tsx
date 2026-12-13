import { Suspense } from "react";
import PlanCompanion from "@/components/PlanCompanion";

export default function PlanCompanionPage({
  params,
}: {
  params: Promise<{ planToken: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening trip plan...</main>}>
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
