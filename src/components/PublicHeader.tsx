"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import BrandMark from "@/components/BrandMark";

export default function PublicHeader({
  isSignedIn,
  showBeta = true,
}: {
  isSignedIn?: boolean;
  showBeta?: boolean;
}) {
  const [signedIn, setSignedIn] = useState(isSignedIn ?? false);
  const needsClientCheck = isSignedIn === undefined;

  useEffect(() => {
    if (!needsClientCheck) return;
    let active = true;
    let unsubscribe: (() => void) | undefined;

    void import("@/lib/supabase/client").then(({ createClient }) => {
      if (!active) return;
      const supabase = createClient();

      void supabase.auth.getUser().then(({ data: { user } }) => {
        if (active) setSignedIn(Boolean(user));
      });

      const {
        data: { subscription },
      } = supabase.auth.onAuthStateChange((_event, session) => {
        if (active) setSignedIn(Boolean(session?.user));
      });
      unsubscribe = () => subscription.unsubscribe();
    });

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [needsClientCheck]);

  return (
    <header className="public-header">
      <div className="public-header-inner">
        <Link
          className="brand"
          href={signedIn ? "/dashboard" : "/"}
          aria-label={signedIn ? "hiplah dashboard" : "hiplah home"}
        >
          <BrandMark />
          <span className="brand-wordmark">
            <span>hiplah</span>
            {showBeta && <span className="public-beta-badge">Beta</span>}
          </span>
        </Link>

        <nav className="public-nav" aria-label="Primary">
          <a
            className="public-nav-link"
            href={signedIn ? "/dashboard" : "/login"}
          >
            {signedIn ? "Dashboard" : "Sign in"}
          </a>
        </nav>
      </div>
    </header>
  );
}
