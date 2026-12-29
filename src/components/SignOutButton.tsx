"use client";

import { useState } from "react";
import { clearAllOfflineData } from "@/lib/offline/db";

export default function SignOutButton({
  className,
  menuItem = false,
}: {
  className?: string;
  menuItem?: boolean;
}) {
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    if (signingOut) return;
    setSigningOut(true);

    try {
      // Atomically wipe all cached Vault PDFs/JSON, Plans, Expense Trackers, outbox, and SW page caches before signing out
      await clearAllOfflineData();

      const response = await fetch("/auth/signout", { method: "POST" });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(payload?.error ?? "Unable to sign out.");
      }

      const { createClient } = await import("@/lib/supabase/client");
      const supabase = createClient();
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) {
        throw new Error(error.message);
      }

      // A hard navigation clears cached authenticated Server Component state.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.assign("/");
    } catch (error) {
      setSigningOut(false);
      window.alert(
        error instanceof Error ? error.message : "Unable to sign out.",
      );
    }
  }

  return (
    <button
      className={className}
      type="button"
      disabled={signingOut}
      aria-busy={signingOut}
      role={menuItem ? "menuitem" : undefined}
      onClick={() => void signOut()}
    >
      {signingOut ? "Signing out..." : "Sign out"}
    </button>
  );
}
