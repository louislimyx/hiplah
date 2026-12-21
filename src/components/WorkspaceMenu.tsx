"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useOnlineStatus } from "@/components/OfflineProvider";
import SignOutButton from "@/components/SignOutButton";
import {
  formatBytes,
  type AccountQuotaUsage,
} from "@/lib/quotas";

export type WorkspaceMenuProps = {
  displayName?: string | null;
  username?: string | null;
  avatarUrl?: string | null;
  email?: string | null;
  quota?: AccountQuotaUsage | null;
};

function clampPercent(value: number, max: number): number {
  if (max <= 0 || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round((value / max) * 100)));
}

export default function WorkspaceMenu({
  displayName,
  username,
  avatarUrl,
  email,
  quota,
}: WorkspaceMenuProps) {
  const pathname = usePathname();
  const online = useOnlineStatus();
  const [open, setOpen] = useState(false);
  const [fetchedQuota, setFetchedQuota] = useState<AccountQuotaUsage | null>(null);
  const quotaFetchedRef = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);

  const photoActive =
    pathname === "/dashboard" ||
    pathname.startsWith("/dashboard/chapters");
  const planActive = pathname.startsWith("/dashboard/plans");
  const financeActive = pathname.startsWith("/dashboard/finance");
  const vaultActive = pathname.startsWith("/dashboard/vault");
  const offlineActive = pathname.startsWith("/offline");
  const profileActive = pathname.startsWith("/dashboard/profile");

  const resolvedQuota = quota ?? fetchedQuota;
  const accountLabel =
    displayName?.trim() ||
    (username ? `@${username}` : email?.trim()) ||
    "Your account";
  const initial =
    displayName?.trim().charAt(0) ||
    username?.charAt(0) ||
    email?.charAt(0) ||
    "";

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

  useEffect(() => {
    if (!open || quota || quotaFetchedRef.current) return;
    let active = true;
    quotaFetchedRef.current = true;
    void fetch("/api/account/quota")
      .then(async (response) => {
        if (!response.ok) return null;
        return (await response.json()) as AccountQuotaUsage;
      })
      .then((payload) => {
        if (active && payload) {
          setFetchedQuota(payload);
        }
      })
      .catch(() => {
        // Ignore transient network errors; quota block falls back gracefully.
      });
    return () => {
      active = false;
    };
  }, [open, quota]);

  const chapterPercent = resolvedQuota
    ? clampPercent(resolvedQuota.chapterCount, resolvedQuota.maxChapters)
    : 0;
  const storagePercent = resolvedQuota
    ? clampPercent(resolvedQuota.storageBytes, resolvedQuota.maxStorageBytes)
    : 0;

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
          <div className="workspace-menu-section-label">Workspaces</div>
          <Link
            role="menuitem"
            href="/dashboard"
            className={`${photoActive ? "workspace-menu-active" : ""}${!online ? " is-offline-muted" : ""}`.trim() || undefined}
            aria-current={photoActive ? "page" : undefined}
            aria-disabled={!online || undefined}
            onClick={(e) => {
              if (!online) {
                e.preventDefault();
                return;
              }
              setOpen(false);
            }}
          >
            <span>hiplah Chapters</span>
          </Link>
          <Link
            role="menuitem"
            href="/dashboard/plans"
            className={`${planActive ? "workspace-menu-active" : ""}${!online ? " is-offline-muted" : ""}`.trim() || undefined}
            aria-current={planActive ? "page" : undefined}
            aria-disabled={!online || undefined}
            onClick={(e) => {
              if (!online) {
                e.preventDefault();
                return;
              }
              setOpen(false);
            }}
          >
            <span>hiplah Plan</span>
          </Link>
          <Link
            role="menuitem"
            href="/dashboard/finance"
            className={`${financeActive ? "workspace-menu-active" : ""}${!online ? " is-offline-muted" : ""}`.trim() || undefined}
            aria-current={financeActive ? "page" : undefined}
            aria-disabled={!online || undefined}
            onClick={(e) => {
              if (!online) {
                e.preventDefault();
                return;
              }
              setOpen(false);
            }}
          >
            <span>hiplah Finance</span>
            <small className="workspace-menu-beta">BETA</small>
          </Link>
          <Link
            role="menuitem"
            href="/dashboard/vault"
            className={`${vaultActive ? "workspace-menu-active" : ""}${!online ? " is-offline-muted" : ""}`.trim() || undefined}
            aria-current={vaultActive ? "page" : undefined}
            aria-disabled={!online || undefined}
            onClick={(e) => {
              if (!online) {
                e.preventDefault();
                return;
              }
              setOpen(false);
            }}
          >
            <span>hiplah Vault</span>
            <small className="workspace-menu-beta">BETA</small>
          </Link>
          <Link
            role="menuitem"
            href="/offline"
            className={offlineActive || !online ? "workspace-menu-active" : undefined}
            aria-current={offlineActive ? "page" : undefined}
            onClick={() => setOpen(false)}
          >
            <span>Offline Packs</span>
            {!online && <small className="workspace-menu-beta">READY</small>}
          </Link>

          <div className="workspace-menu-divider" role="separator" />

          <div className="workspace-menu-profile">
            <div className="workspace-menu-avatar" aria-hidden="true">
              {avatarUrl ? (
                <Image src={avatarUrl} alt="" width={34} height={34} unoptimized />
              ) : initial ? (
                <span>{initial.toUpperCase()}</span>
              ) : (
                <svg viewBox="0 0 24 24">
                  <circle cx="12" cy="8" r="3.25" />
                  <path d="M5.5 19c.65-3.4 3-5.2 6.5-5.2s5.85 1.8 6.5 5.2" />
                </svg>
              )}
            </div>
            <div className="workspace-menu-profile-copy">
              <strong>{accountLabel}</strong>
              {email && email !== accountLabel && <span>{email}</span>}
            </div>
          </div>

          <div className="workspace-menu-quota" aria-label="Account quota">
            {resolvedQuota ? (
              <>
                <div className="workspace-menu-quota-item">
                  <div className="workspace-menu-quota-row">
                    <span>Chapters</span>
                    <strong>
                      {resolvedQuota.chapterCount} / {resolvedQuota.maxChapters} chapters
                    </strong>
                  </div>
                  <div className="workspace-menu-quota-track" aria-hidden="true">
                    <span style={{ width: `${chapterPercent}%` }} />
                  </div>
                </div>
                <div className="workspace-menu-quota-item">
                  <div className="workspace-menu-quota-row">
                    <span>Storage</span>
                    <strong>
                      {formatBytes(resolvedQuota.storageBytes)} /{" "}
                      {formatBytes(resolvedQuota.maxStorageBytes)} storage
                    </strong>
                  </div>
                  <div className="workspace-menu-quota-track" aria-hidden="true">
                    <span style={{ width: `${storagePercent}%` }} />
                  </div>
                </div>
              </>
            ) : (
              <p className="workspace-menu-quota-loading">Loading quota...</p>
            )}
          </div>

          <div className="workspace-menu-divider" role="separator" />

          <Link
            role="menuitem"
            href="/dashboard/profile"
            className={`${profileActive ? "workspace-menu-active" : ""}${!online ? " is-offline-muted" : ""}`.trim() || undefined}
            aria-current={profileActive ? "page" : undefined}
            aria-disabled={!online || undefined}
            onClick={(e) => {
              if (!online) {
                e.preventDefault();
                return;
              }
              setOpen(false);
            }}
          >
            <span>Profile Settings</span>
          </Link>
          {username && (
            <Link
              role="menuitem"
              href={`/u/${username}`}
              className={!online ? "is-offline-muted" : undefined}
              aria-disabled={!online || undefined}
              onClick={(e) => {
                if (!online) {
                  e.preventDefault();
                  return;
                }
                setOpen(false);
              }}
            >
              <span>View Public Profile</span>
            </Link>
          )}
          <Link
            role="menuitem"
            href="/install"
            className={!online ? "is-offline-muted" : undefined}
            aria-disabled={!online || undefined}
            onClick={(e) => {
              if (!online) {
                e.preventDefault();
                return;
              }
              setOpen(false);
            }}
          >
            <span>Install on Mobile</span>
          </Link>

          <div className="workspace-menu-divider" role="separator" />

          <SignOutButton menuItem />
        </div>
      )}
    </div>
  );
}
