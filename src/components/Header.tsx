"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import BrandMark from "@/components/BrandMark";
import { createClient } from "@/lib/supabase/client";

async function copyTextWithFallback(value: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    // Fall through to textarea copy fallback
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = value;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    textarea.style.pointerEvents = "none";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

export default function Header({
  isSignedIn,
  showBeta = false,
  chapterShareToken,
}: {
  isSignedIn?: boolean;
  showBeta?: boolean;
  chapterShareToken?: string;
}) {
  const pathname = usePathname();
  const [signedIn, setSignedIn] = useState(isSignedIn ?? false);
  const [linkCopied, setLinkCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);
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

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  async function handleCopyChapterLink() {
    if (!chapterShareToken || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const isBook = params.get("view") === "book";
    const url = isBook
      ? `${window.location.origin}/c/${chapterShareToken}?view=book`
      : `${window.location.origin}/c/${chapterShareToken}`;
    const copied = await copyTextWithFallback(url);
    if (copied) {
      setLinkCopied(true);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
      copyTimerRef.current = window.setTimeout(() => {
        setLinkCopied(false);
        copyTimerRef.current = null;
      }, 2000);
    }
  }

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
        {chapterShareToken && (
          <button
            type="button"
            className={`viewer-header-share ${linkCopied ? "is-copied" : ""}`}
            onClick={() => void handleCopyChapterLink()}
            aria-label={linkCopied ? "Link copied" : "Copy chapter link"}
            title={linkCopied ? "Link copied" : "Copy chapter link"}
          >
            {linkCopied ? (
              <svg viewBox="0 0 18 18" aria-hidden="true">
                <path d="M4 9.5 7.2 12.7 14 5.5" />
              </svg>
            ) : (
              <svg viewBox="0 0 18 18" aria-hidden="true">
                <path d="m7.2 10.8 3.6-3.6M6.4 6.1l1.1-1.1a3 3 0 0 1 4.2 4.2l-1.1 1.1M7.4 7.7l-1.1 1.1a3 3 0 1 0 4.2 4.2l1.1-1.1" />
              </svg>
            )}
            <span>{linkCopied ? "Copied" : "Share"}</span>
          </button>
        )}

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
