import type { Metadata } from "next";
import { Suspense } from "react";
import OfflinePacksClient from "@/components/OfflinePacksClient";

export const metadata: Metadata = {
  title: "Offline Packs",
  description:
    "Download your hiplah Plan, Vault tickets, and Expense Tracker for reliable airplane-mode access.",
  robots: { index: false, follow: false },
};

export default function OfflinePage() {
  return (
    <Suspense
      fallback={<main className="route-loading">Opening Offline Packs...</main>}
    >
      <OfflinePacksClient />
    </Suspense>
  );
}
