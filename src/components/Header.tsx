"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function Header({
  isSignedIn,
  showBeta = false,
}: {
  isSignedIn?: boolean;
  showBeta?: boolean;
}) {
  const pathname = usePathname();
  const [signedIn, setSignedIn] = useState(isSignedIn ?? false);
  const needsClientCheck = isSignedIn === undefined;
  const isDemo = pathname === "/demo";
  const isViewer = pathname.startsWith("/c/") || pathname === "/demo";
  const showChapterBack = signedIn && isViewer;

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

  return (
    <header className="site-header">
      <div className="header-leading">
        <Link
          className="brand"
          href={signedIn ? "/dashboard" : "/"}
          aria-label={signedIn ? "hiplah dashboard" : "hiplah home"}
        >
          <svg className="brand-mark" viewBox="0 0 38 26" aria-hidden="true">
            <path d="M17.25 3.5 2.75 6.4v15.8l14.5-2.45V3.5Z" />
            <path d="m20.75 3.5 14.5 2.9v15.8l-14.5-2.45V3.5Z" />
          </svg>
          <span className="brand-wordmark">
            <span>hiplah</span>
            {showBeta && <span className="beta-badge">Beta</span>}
          </span>
        </Link>
      </div>

      <div className="header-actions">
        {isDemo ? (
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
