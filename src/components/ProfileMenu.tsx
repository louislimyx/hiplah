"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut } from "@/app/actions/auth";

export default function ProfileMenu({
  displayName,
  username,
  avatarUrl,
  email,
}: {
  displayName?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  email?: string | null;
}) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const accountLabel =
    displayName?.trim() || (username ? `@${username}` : email?.trim()) || "Your account";
  const initial =
    displayName?.trim().charAt(0) || username?.charAt(0) || email?.charAt(0) || "";

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", closeOnOutsideClick);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("mousedown", closeOnOutsideClick);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [open]);

  return (
    <div className="profile-menu" ref={rootRef}>
      <button
        className="profile-menu-trigger"
        type="button"
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((current) => !current)}
      >
        {avatarUrl ? (
          <Image src={avatarUrl} alt="" width={36} height={36} unoptimized />
        ) : initial ? (
          <span aria-hidden="true">{initial.toUpperCase()}</span>
        ) : (
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="12" cy="8" r="3.25" />
            <path d="M5.5 19c.65-3.4 3-5.2 6.5-5.2s5.85 1.8 6.5 5.2" />
          </svg>
        )}
      </button>
      {open && (
        <div className="profile-menu-panel" role="menu">
          <div className="profile-menu-account">
            <strong>{accountLabel}</strong>
            {email && email !== accountLabel && <span>{email}</span>}
          </div>
          <Link role="menuitem" href="/dashboard/profile" onClick={() => setOpen(false)}>
            Profile Settings
          </Link>
          {username && (
            <Link
              role="menuitem"
              href={`/u/${username}`}
              onClick={() => setOpen(false)}
            >
              View Public Profile
            </Link>
          )}
          <Link role="menuitem" href="/install" onClick={() => setOpen(false)}>
            Install on Mobile
          </Link>
          <div className="profile-menu-divider" />
          <form action={signOut}>
            <button role="menuitem" type="submit" onClick={() => setOpen(false)}>
              Sign out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
