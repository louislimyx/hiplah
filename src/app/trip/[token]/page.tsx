import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import UnifiedTripCompanionClient from "@/components/UnifiedTripCompanionClient";
import {
  loadUnifiedCompanionAuth,
  loadUnifiedCompanionTrip,
  unifiedCompanionCookieName,
  verifyUnifiedCompanionSession,
} from "@/lib/unifiedCompanionAuth";

export const metadata: Metadata = {
  title: "Shared Trip",
  description: "Private companion trip on hiplah.",
  robots: { index: false, follow: false },
};

export default function UnifiedTripCompanionPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening trip...</main>}>
      <UnifiedTripCompanionContent params={params} />
    </Suspense>
  );
}

async function UnifiedTripCompanionContent({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;

  const auth = await loadUnifiedCompanionAuth(token);
  if (!auth || !auth.is_enabled) {
    return (
      <UnifiedTripCompanionClient
        token={token}
        initialState={{ status: "inactive" }}
      />
    );
  }

  const pinRequired = Boolean(auth.pin_hash && auth.pin_salt);
  if (pinRequired) {
    const cookieStore = await cookies();
    const cookieVal = cookieStore.get(
      unifiedCompanionCookieName(auth.link_id),
    )?.value;
    const session = verifyUnifiedCompanionSession(cookieVal, auth);
    if (!session) {
      return (
        <UnifiedTripCompanionClient
          token={token}
          initialState={{ status: "locked", title: auth.title }}
        />
      );
    }
  }

  const trip = await loadUnifiedCompanionTrip(token);
  if (!trip) {
    return (
      <UnifiedTripCompanionClient
        token={token}
        initialState={{ status: "inactive" }}
      />
    );
  }

  return (
    <UnifiedTripCompanionClient
      token={token}
      initialState={{ status: "unlocked", trip, pinProtected: pinRequired }}
    />
  );
}
