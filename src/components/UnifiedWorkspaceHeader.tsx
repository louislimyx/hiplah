"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useOnlineStatus } from "@/components/OfflineProvider";
import WorkspaceMenu from "@/components/WorkspaceMenu";
import { formatCountriesDisplay, normalizeCountries } from "@/lib/countries";
import { formatDateRange } from "@/lib/dates";
import { loadUnifiedShareModal } from "@/lib/lazy-modals";
import { getTripPack, type TripPackRecord } from "@/lib/offline/db";
import { downloadTripPack } from "@/lib/offline/packDownload";
import type { AccountQuotaUsage } from "@/lib/quotas";

const UnifiedShareModal = dynamic(loadUnifiedShareModal, { ssr: false });

export type WorkspaceModuleKey = "chapter" | "plan" | "vault" | "finance";
export type WorkspaceShellMode = "owner" | "sample";

export type WorkspaceLinks = {
  chapterId: string | null;
  planId: string | null;
  vaultId: string | null;
  trackerId: string | null;
};

export type UnifiedWorkspaceHeaderProps = {
  mode?: WorkspaceShellMode;
  activeModule: WorkspaceModuleKey;
  title: string;
  country?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  category?: string | null;
  links?: WorkspaceLinks;
  backHref?: string;
  backLabel?: string;
  ownerDisplayName?: string | null;
  defaultBaseCurrency?: string;
  profileDisplayName?: string | null;
  profileUsername?: string | null;
  profileAvatarUrl?: string | null;
  profileEmail?: string | null;
  profileQuota?: AccountQuotaUsage | null;
  centerControls?: React.ReactNode;
  extraActions?: React.ReactNode;
  onNavigate?: (label: string, run: () => void) => void;
  hideTabs?: boolean;
  hideTitleRow?: boolean;
  showMobileModeRow?: boolean;
  purePhotoOverflow?: boolean;
  defaultChapterShareView?: "gallery" | "book";
};

const MODULE_META: Array<{
  key: WorkspaceModuleKey;
  label: string;
  addLabel: string;
  sampleHref: string;
}> = [
  { key: "chapter", label: "Chapter", addLabel: "Add Chapter", sampleHref: "/demo/chapter" },
  { key: "plan", label: "Plan", addLabel: "Add Plan", sampleHref: "/demo/plan" },
  { key: "vault", label: "Vault", addLabel: "Add Vault", sampleHref: "/demo/vault" },
  { key: "finance", label: "Finance", addLabel: "Add Finance", sampleHref: "/demo/finance" },
];

const EMPTY_LINKS: WorkspaceLinks = {
  chapterId: null,
  planId: null,
  vaultId: null,
  trackerId: null,
};

function computePackId(links: WorkspaceLinks): string | null {
  if (links.planId) return `trip-${links.planId}`;
  if (links.vaultId) return `vault-${links.vaultId}`;
  if (links.trackerId) return `finance-${links.trackerId}`;
  return null;
}

function formatSyncedAge(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(diffMs) || diffMs < 60_000) return "Synced just now";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `Synced ${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `Synced ${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `Synced ${days}d ago`;
}

export default function UnifiedWorkspaceHeader({
  mode = "owner",
  activeModule,
  title,
  country,
  startDate,
  endDate,
  category,
  links = EMPTY_LINKS,
  backHref,
  backLabel,
  ownerDisplayName,
  defaultBaseCurrency = "SGD",
  profileDisplayName,
  profileUsername,
  profileAvatarUrl,
  profileEmail,
  profileQuota,
  centerControls,
  extraActions,
  onNavigate,
  hideTabs = false,
  hideTitleRow = false,
  showMobileModeRow = false,
  purePhotoOverflow = false,
  defaultChapterShareView = "gallery",
}: UnifiedWorkspaceHeaderProps) {
  const router = useRouter();
  const online = useOnlineStatus();
  const isSample = mode === "sample";

  const resolvedBackHref = backHref ?? (isSample ? "/demo" : "/dashboard");
  const resolvedBackLabel = backLabel ?? (isSample ? "Samples" : "Home");

  const packId = isSample ? null : computePackId(links);
  const canSaveOffline = !isSample && Boolean(packId);

  const [savedPack, setSavedPack] = useState<TripPackRecord | null>(null);
  const activeSavedPack =
    packId && savedPack?.packId === packId ? savedPack : null;
  const [offlineSyncing, setOfflineSyncing] = useState(false);
  const [offlineProgress, setOfflineProgress] = useState("");
  const [offlineError, setOfflineError] = useState("");

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [offlineMenuOpen, setOfflineMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMounted, setShareMounted] = useState(false);
  const [creatingModule, setCreatingModule] =
    useState<WorkspaceModuleKey | null>(null);
  const [addError, setAddError] = useState("");
  const desktopAddMenuRef = useRef<HTMLDivElement>(null);
  const mobileAddMenuRef = useRef<HTMLDivElement>(null);
  const overflowAddMenuRef = useRef<HTMLDivElement>(null);
  const offlineMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!packId) return;
    let active = true;
    void getTripPack(packId)
      .then((record) => {
        if (active) setSavedPack(record ?? null);
      })
      .catch(() => {
        if (active) setSavedPack(null);
      });
    return () => {
      active = false;
    };
  }, [packId]);

  useEffect(() => {
    if (!addMenuOpen && !offlineMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      const target = event.target as Node;
      const insideDesktop = desktopAddMenuRef.current?.contains(target);
      const insideMobile = mobileAddMenuRef.current?.contains(target);
      const insideOverflow = overflowAddMenuRef.current?.contains(target);
      const insideOffline = offlineMenuRef.current?.contains(target);
      if (!insideDesktop && !insideMobile && !insideOverflow) {
        setAddMenuOpen(false);
      }
      if (!insideOffline) {
        setOfflineMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setAddMenuOpen(false);
        setOfflineMenuOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [addMenuOpen, offlineMenuOpen]);

  const dateRangeLabel =
    startDate || endDate
      ? formatDateRange(startDate ?? null, endDate ?? null, "")
      : "";
  const formattedCountry =
    formatCountriesDisplay(normalizeCountries(country), {
      maxVisible: 3,
      separator: " · ",
    }) || null;
  const metaText = [formattedCountry, dateRangeLabel || null, category || null]
    .filter(Boolean)
    .join(" · ");

  function getHrefForModule(key: WorkspaceModuleKey): string | null {
    if (isSample) {
      return MODULE_META.find((m) => m.key === key)?.sampleHref ?? null;
    }
    if (key === "chapter" && links.chapterId) {
      return `/dashboard/chapters/${links.chapterId}`;
    }
    if (key === "plan" && links.planId) {
      return `/dashboard/plans/${links.planId}`;
    }
    if (key === "vault" && links.vaultId) {
      return `/dashboard/vault/${links.vaultId}`;
    }
    if (key === "finance" && links.trackerId) {
      return `/dashboard/finance/${links.trackerId}`;
    }
    return null;
  }

  const linkedModules = isSample
    ? MODULE_META
    : MODULE_META.filter(
        (m) => m.key === activeModule || Boolean(getHrefForModule(m.key)),
      );
  const missingModules = isSample
    ? []
    : MODULE_META.filter(
        (m) => m.key !== activeModule && !getHrefForModule(m.key),
      );

  const isPurePhotoChapter =
    !isSample && purePhotoOverflow && linkedModules.length === 1;
  const showTabBar = !hideTabs && !isPurePhotoChapter;
  const showOverflowAddMenu = isPurePhotoChapter && missingModules.length > 0;
  const canShare =
    !isSample &&
    Boolean(
      links.chapterId || links.planId || links.vaultId || links.trackerId,
    );

  const cleanBackLabel = resolvedBackLabel.replace(/^←\s*/, "").trim() || "Home";

  function navigateWithGuard(label: string, href: string) {
    if (onNavigate) {
      onNavigate(label, () => router.push(href));
    } else {
      router.push(href);
    }
  }

  async function handleSaveOffline() {
    if (!packId || offlineSyncing || !online) return;
    setOfflineSyncing(true);
    setOfflineProgress("Saving...");
    setOfflineError("");
    try {
      const saved = await downloadTripPack(
        {
          packId,
          title: title.trim() || "Trip",
          subtitle: country ?? null,
          dateRange: dateRangeLabel || null,
          planId: links.planId,
          vaultId: links.vaultId,
          trackerId: links.trackerId,
          summary: activeSavedPack?.summary ?? {},
          updatedAt: new Date().toISOString(),
        },
        (step) => {
          if (step.toLowerCase().includes("file")) {
            setOfflineProgress(step.replace("Downloading ", ""));
          } else {
            setOfflineProgress("Saving...");
          }
        },
      );
      setSavedPack(saved);
    } catch (err) {
      setOfflineError(
        err instanceof Error ? err.message : "Unable to save offline pack.",
      );
    } finally {
      setOfflineSyncing(false);
      setOfflineProgress("");
    }
  }

  async function handleAddModule(target: WorkspaceModuleKey) {
    if (isSample || creatingModule || !online) return;
    const runCreate = async () => {
      setCreatingModule(target);
      setAddError("");
      setAddMenuOpen(false);
      const safeTitle = title.trim() || "Untitled Trip";

      try {
        if (target === "chapter") {
          const res = await fetch("/api/dashboard/chapters", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: safeTitle,
              country: country || "",
              category: category || "",
              eventDate: startDate || null,
              endDate: endDate || startDate || null,
              visibility: "shareable",
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            chapter?: { id: string };
          };
          if (!res.ok || !data.chapter?.id) {
            throw new Error(data.error ?? "Unable to create chapter.");
          }
          const newChapterId = data.chapter.id;
          await Promise.all([
            links.planId
              ? fetch(`/api/plans/${links.planId}/link`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ chapterId: newChapterId }),
                }).catch(() => null)
              : Promise.resolve(),
            links.vaultId
              ? fetch(`/api/vault/${links.vaultId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ chapter_id: newChapterId }),
                }).catch(() => null)
              : Promise.resolve(),
            links.trackerId
              ? fetch(`/api/finance/${links.trackerId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ chapter_id: newChapterId }),
                }).catch(() => null)
              : Promise.resolve(),
          ]);
          router.push(`/dashboard/chapters/${newChapterId}?mode=edit`);
          router.refresh();
          return;
        }

        if (target === "plan") {
          const res = await fetch("/api/plans", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: safeTitle,
              country: country || null,
              startDate: startDate || null,
              endDate: endDate || startDate || null,
              chapterId: links.chapterId || undefined,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            plan?: { id: string };
          };
          if (!res.ok || !data.plan?.id) {
            throw new Error(data.error ?? "Unable to create plan.");
          }
          const newPlanId = data.plan.id;
          await Promise.all([
            links.vaultId
              ? fetch(`/api/vault/${links.vaultId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ plan_id: newPlanId }),
                }).catch(() => null)
              : Promise.resolve(),
            links.trackerId
              ? fetch(`/api/finance/${links.trackerId}`, {
                  method: "PATCH",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ plan_id: newPlanId }),
                }).catch(() => null)
              : Promise.resolve(),
          ]);
          router.push(`/dashboard/plans/${newPlanId}`);
          router.refresh();
          return;
        }

        if (target === "vault") {
          const res = await fetch("/api/vault", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: safeTitle,
              country: country || null,
              start_date: startDate || null,
              end_date: endDate || startDate || null,
              plan_id: links.planId || null,
              finance_tracker_id: links.trackerId || null,
              chapter_id: links.chapterId || null,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            vault?: { id: string };
          };
          if (!res.ok || !data.vault?.id) {
            throw new Error(data.error ?? "Unable to create vault.");
          }
          router.push(`/dashboard/vault/${data.vault.id}`);
          router.refresh();
          return;
        }

        if (target === "finance") {
          const memberName =
            ownerDisplayName?.trim() || profileDisplayName?.trim() || "Me";
          const res = await fetch("/api/finance", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              title: safeTitle,
              base_currency: defaultBaseCurrency || "SGD",
              memberNames: [memberName],
              planId: links.planId || undefined,
              chapterId: links.chapterId || undefined,
            }),
          });
          const data = (await res.json().catch(() => ({}))) as {
            error?: string;
            tracker?: { id: string };
          };
          if (!res.ok || !data.tracker?.id) {
            throw new Error(data.error ?? "Unable to create finance tracker.");
          }
          const newTrackerId = data.tracker.id;
          if (links.vaultId) {
            await fetch(`/api/vault/${links.vaultId}`, {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ finance_tracker_id: newTrackerId }),
            }).catch(() => null);
          }
          router.push(`/dashboard/finance/${newTrackerId}`);
          router.refresh();
        }
      } catch (err) {
        setAddError(
          err instanceof Error ? err.message : "Unable to add tool.",
        );
        setCreatingModule(null);
      }
    };

    if (onNavigate) {
      const label =
        MODULE_META.find((m) => m.key === target)?.addLabel ?? "Add tool";
      onNavigate(label, () => void runCreate());
    } else {
      void runCreate();
    }
  }

  function getOfflineHref(targetModule?: WorkspaceModuleKey): string {
    if (!packId) return "/offline";
    const params = new URLSearchParams({ trip: packId });
    if (
      targetModule === "plan" ||
      targetModule === "vault" ||
      targetModule === "finance"
    ) {
      params.set("tab", targetModule);
    }
    return `/offline?${params.toString()}`;
  }

  function renderModuleTabs() {
    return linkedModules.map((mod) => {
      const isActive = mod.key === activeModule;
      const href = getHrefForModule(mod.key);
      if (isActive || !href) {
        return (
          <span
            key={mod.key}
            role="tab"
            aria-selected={isActive}
            className={`unified-ws-tab ${isActive ? "is-active" : ""}`}
          >
            {mod.label}
          </span>
        );
      }
      if (!isSample && !online && mod.key !== "chapter") {
        const offlineHref = getOfflineHref(mod.key);
        return (
          <button
            key={mod.key}
            type="button"
            role="tab"
            aria-selected={false}
            className="unified-ws-tab"
            onClick={() => {
              window.location.assign(offlineHref);
            }}
          >
            {mod.label}
          </button>
        );
      }
      if (onNavigate) {
        return (
          <button
            key={mod.key}
            type="button"
            role="tab"
            aria-selected={false}
            className="unified-ws-tab"
            onClick={() => navigateWithGuard(mod.label, href)}
          >
            {mod.label}
          </button>
        );
      }
      return (
        <Link
          key={mod.key}
          href={href}
          role="tab"
          aria-selected={false}
          className="unified-ws-tab"
        >
          {mod.label}
        </Link>
      );
    });
  }

  const offlineTooltip = !online
    ? activeSavedPack
      ? `Offline ready (${formatSyncedAge(activeSavedPack.savedAt)}) · Open Offline Mode`
      : "Reconnect to save offline pack"
    : offlineSyncing
      ? offlineProgress || "Saving offline..."
      : activeSavedPack
        ? `Offline ready (${formatSyncedAge(activeSavedPack.savedAt)}) · Offline options`
        : "Save Plan, Vault, and Finance for offline access";

  return (
    <>
      <div
        className={`unified-ws-topbar ${isSample ? "is-sample-mode" : ""}`}
        role="banner"
        aria-label={isSample ? "Sample preview navigation" : "Workspace navigation"}
      >
        <div className="unified-ws-topbar-inner">
          <div className="unified-ws-topbar-left">
            {onNavigate ? (
              <button
                type="button"
                className="unified-ws-back-btn"
                aria-label={`Back to ${cleanBackLabel}`}
                onClick={() => navigateWithGuard(cleanBackLabel, resolvedBackHref)}
              >
                <svg
                  viewBox="0 0 18 18"
                  width="16"
                  height="16"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M11 4.5 6.5 9l4.5 4.5M7 9h6.5" />
                </svg>
                <span className="unified-ws-back-text">{cleanBackLabel}</span>
              </button>
            ) : (
              <Link
                href={resolvedBackHref}
                className="unified-ws-back-btn"
                aria-label={`Back to ${cleanBackLabel}`}
              >
                <svg
                  viewBox="0 0 18 18"
                  width="16"
                  height="16"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <path d="M11 4.5 6.5 9l4.5 4.5M7 9h6.5" />
                </svg>
                <span className="unified-ws-back-text">{cleanBackLabel}</span>
              </Link>
            )}

            {centerControls && (
              <div className="unified-ws-topbar-center">{centerControls}</div>
            )}
          </div>

          {showTabBar && (
            <nav
              className="unified-ws-topbar-tabs"
              aria-label="Trip modules"
            >
              <div className="unified-ws-tabs" role="tablist">
                {renderModuleTabs()}
              </div>
              {missingModules.length > 0 && (
                <div className="unified-ws-add-wrap" ref={desktopAddMenuRef}>
                  <button
                    type="button"
                    className={`unified-ws-add-btn ${addMenuOpen ? "is-open" : ""}`}
                    aria-expanded={addMenuOpen}
                    aria-haspopup="menu"
                    disabled={Boolean(creatingModule) || !online}
                    title={!online ? "Reconnect to add a tool" : "Add trip tool"}
                    onClick={() => setAddMenuOpen((open) => !open)}
                  >
                    <span aria-hidden="true">+</span>
                    <span className="unified-ws-add-label">
                      {creatingModule
                        ? `Adding ${
                            MODULE_META.find((m) => m.key === creatingModule)
                              ?.label ?? "tool"
                          }...`
                        : "Add"}
                    </span>
                  </button>
                  {addMenuOpen && (
                    <div
                      className="unified-ws-add-menu"
                      role="menu"
                      aria-label="Add trip module"
                    >
                      {missingModules.map((mod) => (
                        <button
                          key={mod.key}
                          type="button"
                          role="menuitem"
                          className="unified-ws-add-item"
                          onClick={() => void handleAddModule(mod.key)}
                        >
                          <span>{mod.addLabel}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </nav>
          )}

          <div className="unified-ws-topbar-right">
            {isSample ? (
              <>
                <Link href="/" className="unified-ws-sample-home">
                  Home
                </Link>
                <Link href="/login" className="unified-ws-sample-cta">
                  Get Started
                </Link>
              </>
            ) : (
              <>
                {extraActions}

                {canSaveOffline && (
                  <div className="unified-ws-add-wrap" ref={offlineMenuRef}>
                    <button
                      type="button"
                      className={`unified-ws-icon-btn ${activeSavedPack ? "is-ready" : ""} ${offlineSyncing ? "is-syncing" : ""} ${offlineMenuOpen ? "is-open" : ""}`}
                      disabled={
                        offlineSyncing || (!activeSavedPack && !online)
                      }
                      aria-label={offlineTooltip}
                      aria-expanded={activeSavedPack ? offlineMenuOpen : undefined}
                      aria-haspopup={activeSavedPack ? "menu" : undefined}
                      title={offlineTooltip}
                      onClick={() => {
                        if (activeSavedPack) {
                          setOfflineMenuOpen((open) => !open);
                        } else {
                          void handleSaveOffline();
                        }
                      }}
                    >
                      <svg
                        viewBox="0 0 18 18"
                        width="16"
                        height="16"
                        aria-hidden="true"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {activeSavedPack ? (
                          <path d="M3.5 9.5 7 13l7.5-8" />
                        ) : (
                          <path d="M9 3v8.5m0 0-3-3m3 3 3-3M3.5 14.5h11" />
                        )}
                      </svg>
                    </button>

                    {activeSavedPack && offlineMenuOpen && (
                      <div
                        className="unified-ws-add-menu unified-ws-offline-menu"
                        role="menu"
                        aria-label="Offline pack options"
                      >
                        <div className="unified-ws-offline-status">
                          {formatSyncedAge(activeSavedPack.savedAt)}
                        </div>
                        <a
                          href={getOfflineHref(activeModule)}
                          role="menuitem"
                          className="unified-ws-add-item"
                          onClick={() => setOfflineMenuOpen(false)}
                        >
                          <span>Open Offline Mode</span>
                        </a>
                        <button
                          type="button"
                          role="menuitem"
                          className="unified-ws-add-item"
                          disabled={offlineSyncing || !online}
                          onClick={() => {
                            setOfflineMenuOpen(false);
                            void handleSaveOffline();
                          }}
                        >
                          <span>
                            {online
                              ? "Refresh offline pack"
                              : "Reconnect to refresh"}
                          </span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {canShare && (
                  <button
                    type="button"
                    className="unified-ws-share-btn"
                    aria-label="Share"
                    onMouseEnter={() => void loadUnifiedShareModal()}
                    onFocus={() => void loadUnifiedShareModal()}
                    onClick={() => {
                      setShareMounted(true);
                      setShareOpen(true);
                    }}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      width="15"
                      height="15"
                      aria-hidden="true"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="1.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <circle cx="18" cy="5" r="3" />
                      <circle cx="6" cy="12" r="3" />
                      <circle cx="18" cy="19" r="3" />
                      <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                      <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                    </svg>
                    <span className="unified-ws-share-text">Share</span>
                  </button>
                )}

                {showOverflowAddMenu && (
                  <div className="unified-ws-add-wrap" ref={overflowAddMenuRef}>
                    <button
                      type="button"
                      className={`unified-ws-icon-btn ${addMenuOpen ? "is-open" : ""}`}
                      aria-label="Add trip tool"
                      aria-expanded={addMenuOpen}
                      aria-haspopup="menu"
                      disabled={Boolean(creatingModule) || !online}
                      title={!online ? "Reconnect to add a tool" : "Add trip tool"}
                      onClick={() => setAddMenuOpen((open) => !open)}
                    >
                      <svg
                        viewBox="0 0 18 18"
                        width="16"
                        height="16"
                        aria-hidden="true"
                        fill="currentColor"
                      >
                        <circle cx="4" cy="9" r="1.35" />
                        <circle cx="9" cy="9" r="1.35" />
                        <circle cx="14" cy="9" r="1.35" />
                      </svg>
                    </button>

                    {addMenuOpen && (
                      <div
                        className="unified-ws-add-menu"
                        role="menu"
                        aria-label="Add trip module"
                      >
                        {missingModules.map((mod) => (
                          <button
                            key={mod.key}
                            type="button"
                            role="menuitem"
                            className="unified-ws-add-item"
                            onClick={() => void handleAddModule(mod.key)}
                          >
                            <span>{mod.addLabel}</span>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                <WorkspaceMenu
                  displayName={profileDisplayName ?? ownerDisplayName}
                  username={profileUsername}
                  avatarUrl={profileAvatarUrl}
                  email={profileEmail}
                  quota={profileQuota}
                />
              </>
            )}
          </div>
        </div>
      </div>

      {(showTabBar ||
        !hideTitleRow ||
        (showMobileModeRow && Boolean(centerControls)) ||
        offlineError ||
        addError) && (
        <header
          className={`unified-ws-header ${hideTitleRow ? "is-title-hidden" : ""}`}
          aria-label="Trip workspace header"
        >
          {showTabBar && (
            <nav
              className="unified-ws-tabbar unified-ws-mobile-tabbar"
              aria-label="Trip modules"
            >
              <div className="unified-ws-tabs" role="tablist">
                {renderModuleTabs()}
              </div>

              {missingModules.length > 0 && (
                <div className="unified-ws-add-wrap" ref={mobileAddMenuRef}>
                  <button
                    type="button"
                    className={`unified-ws-add-btn ${addMenuOpen ? "is-open" : ""}`}
                    aria-expanded={addMenuOpen}
                    aria-haspopup="menu"
                    disabled={Boolean(creatingModule) || !online}
                    title={!online ? "Reconnect to add a tool" : "Add trip tool"}
                    onClick={() => setAddMenuOpen((open) => !open)}
                  >
                    <span aria-hidden="true">+</span>
                    <span className="unified-ws-add-label">
                      {creatingModule
                        ? `Adding ${
                            MODULE_META.find((m) => m.key === creatingModule)
                              ?.label ?? "tool"
                          }...`
                        : "Add tool"}
                    </span>
                  </button>

                  {addMenuOpen && (
                    <div
                      className="unified-ws-add-menu"
                      role="menu"
                      aria-label="Add trip module"
                    >
                      {missingModules.map((mod) => (
                        <button
                          key={mod.key}
                          type="button"
                          role="menuitem"
                          className="unified-ws-add-item"
                          onClick={() => void handleAddModule(mod.key)}
                        >
                          <span>{mod.addLabel}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </nav>
          )}

          {!hideTitleRow && (
            <div className="unified-ws-identity-row">
              <h1 className="unified-ws-title">
                {title.trim() || "Untitled Trip"}
              </h1>
              {(metaText || centerControls) && (
                <div className="unified-ws-meta-row">
                  {metaText ? (
                    <p className="unified-ws-meta">{metaText}</p>
                  ) : (
                    <span className="unified-ws-meta-spacer" aria-hidden="true" />
                  )}
                  {centerControls && (
                    <div className="unified-ws-meta-mode-controls">
                      {centerControls}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {hideTitleRow && showMobileModeRow && centerControls && (
            <div className="unified-ws-mobile-mode-strip">
              {metaText && <p className="unified-ws-meta">{metaText}</p>}
              <div className="unified-ws-meta-mode-controls">
                {centerControls}
              </div>
            </div>
          )}

          {(offlineError || addError) && (
            <p className="unified-ws-error" role="alert">
              {offlineError || addError}
            </p>
          )}
        </header>
      )}

      {!isSample && shareMounted && shareOpen && (
        <UnifiedShareModal
          title={title}
          links={links}
          defaultChapterView={defaultChapterShareView}
          onClose={() => setShareOpen(false)}
        />
      )}
    </>
  );
}
