"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

export default function WorkspaceMenu() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const photoActive =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/chapters/");
  const planActive = pathname.startsWith("/dashboard/plans");
  const financeActive = pathname.startsWith("/dashboard/finance");

  useEffect(() => {
    queueMicrotask(() => setOpen(false));
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    function closeOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !rootRef.current?.contains(event.target)
      ) {
        setOpen(false);
      }
    }
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="workspace-menu" ref={rootRef}>
      <button
        className="workspace-menu-trigger"
        type="button"
        aria-label="Open menu"
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((current) => !current)}
      >
        <svg
          viewBox="0 0 18 18"
          width="18"
          height="18"
          aria-hidden="true"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        >
          <path d="M2 4.5h14M2 9h14M2 13.5h14" />
        </svg>
      </button>
      {open && (
        <div className="workspace-menu-panel" role="menu">
          <Link
            role="menuitem"
            href="/dashboard"
            className={photoActive ? "workspace-menu-active" : undefined}
            aria-current={photoActive ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            <span>hiplah Chapters</span>
          </Link>
          <Link
            role="menuitem"
            href="/dashboard/plans"
            className={planActive ? "workspace-menu-active" : undefined}
            aria-current={planActive ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            <span>hiplah Plan</span>
            <small className="workspace-menu-beta">BETA</small>
          </Link>
          <Link
            role="menuitem"
            href="/dashboard/finance"
            className={financeActive ? "workspace-menu-active" : undefined}
            aria-current={financeActive ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            <span>hiplah Finance</span>
            <small className="workspace-menu-beta">BETA</small>
          </Link>
        </div>
      )}
    </div>
  );
}
