"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import BrandMark from "@/components/BrandMark";
import { createClient } from "@/lib/supabase/client";

export default function PublicHeader({
  isSignedIn,
  showBeta = true,
}: {
  isSignedIn?: boolean;
  showBeta?: boolean;
}) {
  const pathname = usePathname();
  const [signedIn, setSignedIn] = useState(isSignedIn ?? false);
  const needsClientCheck = isSignedIn === undefined;

  useEffect(() => {
    const supabase = createClient();
    let active = true;

    if (needsClientCheck) {
      void supabase.auth.getUser().then(({ data: { user } }) => {
        if (active) setSignedIn(Boolean(user));
      });
    }
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSignedIn(Boolean(session?.user));
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [needsClientCheck]);

  const isSamplesActive = pathname === "/demo" || pathname.startsWith("/demo/");
  const isAboutActive = pathname === "/about";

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
          <Link
            className={`public-nav-link ${isSamplesActive ? "is-active" : ""}`}
            href="/demo"
            aria-current={isSamplesActive ? "page" : undefined}
          >
            Samples
          </Link>
          <Link
            className={`public-nav-link ${isAboutActive ? "is-active" : ""}`}
            href="/about"
            aria-current={isAboutActive ? "page" : undefined}
          >
            About
          </Link>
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
