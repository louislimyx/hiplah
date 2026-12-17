import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import FinanceCompanionClient from "@/components/FinanceCompanionClient";
import {
  financeCompanionCookieName,
  loadFinanceCompanionAuth,
  loadFinanceCompanionDetail,
  verifyFinanceCompanionSession,
} from "@/lib/financeCompanionAuth";

export const metadata: Metadata = {
  title: "Shared Expense Tracker",
  description: "Private companion expense tracker on hiplah.",
  robots: { index: false, follow: false },
};

export default function FinanceCompanionPage({
  params,
}: {
  params: Promise<{ financeToken: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="route-loading">Opening expense tracker...</main>
      }
    >
      <FinanceCompanionContent params={params} />
    </Suspense>
  );
}

async function FinanceCompanionContent({
  params,
}: {
  params: Promise<{ financeToken: string }>;
}) {
  await connection();
  const { financeToken } = await params;

  const auth = await loadFinanceCompanionAuth(financeToken);
  if (!auth || !auth.companion_enabled || !auth.pin_hash || !auth.pin_salt) {
    return (
      <FinanceCompanionClient
        financeToken={financeToken}
        initialState={{ status: "inactive" }}
      />
    );
  }

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(
    financeCompanionCookieName(auth.tracker_id),
  )?.value;
  const session = verifyFinanceCompanionSession(cookieVal, auth);

  if (!session) {
    return (
      <FinanceCompanionClient
        financeToken={financeToken}
        initialState={{ status: "locked", title: auth.title }}
      />
    );
  }

  const detail = await loadFinanceCompanionDetail(auth.tracker_id);
  if (!detail) {
    return (
      <FinanceCompanionClient
        financeToken={financeToken}
        initialState={{ status: "inactive" }}
      />
    );
  }

  return (
    <FinanceCompanionClient
      financeToken={financeToken}
      initialState={{ status: "unlocked", detail }}
    />
  );
}
