"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import BrandMark from "@/components/BrandMark";

export default function Header({
  isSignedIn,
  showBeta = false,
  showNav = false,
}: {
  isSignedIn?: boolean;
  showBeta?: boolean;
  showNav?: boolean;
}) {
  const pathname = usePathname();
  const [signedIn, setSignedIn] = useState(isSignedIn ?? false);
  const needsClientCheck = isSignedIn === undefined;
  const isDemoChapter = pathname === "/demo/chapter";
  const isViewer = pathname.startsWith("/c/") || isDemoChapter;
  const showChapterBack = signedIn && isViewer;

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
    <header className="site-header">
      <div className="header-leading">
        <Link
          className="brand"
          href={signedIn ? "/dashboard" : "/"}
          aria-label={signedIn ? "hiplah dashboard" : "hiplah home"}
        >
          <BrandMark />
          <span className="brand-wordmark">
            <span>hiplah</span>
            {showBeta && <span className="beta-badge">Beta</span>}
          </span>
        </Link>
      </div>

      <div className="header-actions">
        {showNav ? (
          <nav className="header-nav-links" aria-label="Primary">
            <Link
              className={`header-nav-link ${pathname === "/demo" ? "is-active" : ""}`}
              href="/demo"
            >
              Samples
            </Link>
            <Link
              className={`header-nav-link ${pathname === "/about" ? "is-active" : ""}`}
              href="/about"
            >
              About
            </Link>
            <a
              className="header-auth-link"
              href={signedIn ? "/dashboard" : "/login"}
            >
              {signedIn ? "Dashboard" : "Sign in"}
            </a>
          </nav>
        ) : isDemoChapter ? (
          <>
            {!signedIn && (
              <a className="header-auth-link" href="/login">
                Sign in
              </a>
            )}
            <Link
              className="header-create-link"
              href={signedIn ? "/dashboard/chapters/new" : "/login"}
            >
              Start a Chapter
            </Link>
          </>
        ) : showChapterBack ? (
          <Link
            className="viewer-back"
            href="/dashboard"
            aria-label="Back to chapters"
            title="Back to chapters"
          >
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="m12.75 4.5-5.5 5.5 5.5 5.5M7.75 10h8" />
            </svg>
          </Link>
        ) : (
          <a className="header-auth-link" href={signedIn ? "/dashboard" : "/login"}>
            {signedIn ? "Dashboard" : "Sign in"}
          </a>
        )}
      </div>
    </header>
  );
}
