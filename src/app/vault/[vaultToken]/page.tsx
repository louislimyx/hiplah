import type { Metadata } from "next";
import { cookies } from "next/headers";
import { connection } from "next/server";
import { Suspense } from "react";
import VaultCompanionClient from "@/components/VaultCompanionClient";
import {
  loadVaultCompanionAuth,
  loadVaultCompanionDetail,
  vaultCompanionCookieName,
  verifyVaultCompanionSession,
} from "@/lib/vaultCompanionAuth";

export const metadata: Metadata = {
  title: "Shared Vault",
  description: "Private companion booking vault on hiplah.",
  robots: { index: false, follow: false },
};

export default function VaultCompanionPage({
  params,
}: {
  params: Promise<{ vaultToken: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening vault...</main>}>
      <VaultCompanionContent params={params} />
    </Suspense>
  );
}

async function VaultCompanionContent({
  params,
}: {
  params: Promise<{ vaultToken: string }>;
}) {
  await connection();
  const { vaultToken } = await params;

  const auth = await loadVaultCompanionAuth(vaultToken);
  if (!auth || !auth.companion_enabled || !auth.pin_hash || !auth.pin_salt) {
    return (
      <VaultCompanionClient
        vaultToken={vaultToken}
        initialState={{ status: "inactive" }}
      />
    );
  }

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(
    vaultCompanionCookieName(auth.vault_id),
  )?.value;
  const session = verifyVaultCompanionSession(cookieVal, auth);

  if (!session) {
    return (
      <VaultCompanionClient
        vaultToken={vaultToken}
        initialState={{ status: "locked", title: auth.title }}
      />
    );
  }

  const detail = await loadVaultCompanionDetail(auth.vault_id);
  if (!detail) {
    return (
      <VaultCompanionClient
        vaultToken={vaultToken}
        initialState={{ status: "inactive" }}
      />
    );
  }

  return (
    <VaultCompanionClient
      vaultToken={vaultToken}
      initialState={{ status: "unlocked", detail }}
    />
  );
}
