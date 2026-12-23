"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useOnlineStatus } from "@/components/OfflineProvider";
import { formatDateRange } from "@/lib/dates";
import { loadUnifiedShareModal } from "@/lib/lazy-modals";
import { getTripPack, type TripPackRecord } from "@/lib/offline/db";
import { downloadTripPack } from "@/lib/offline/packDownload";

const UnifiedShareModal = dynamic(loadUnifiedShareModal, { ssr: false });

export type WorkspaceModuleKey = "chapter" | "plan" | "vault" | "finance";

export type WorkspaceLinks = {
  chapterId: string | null;
  planId: string | null;
  vaultId: string | null;
  trackerId: string | null;
};

export type UnifiedWorkspaceHeaderProps = {
  activeModule: WorkspaceModuleKey;
  title: string;
  country?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  category?: string | null;
  links: WorkspaceLinks;
  backHref?: string;
  backLabel?: string;
  ownerDisplayName?: string | null;
  defaultBaseCurrency?: string;
  extraActions?: React.ReactNode;
  onShare?: () => void;
  onSharePrefetch?: () => void;
  onNavigate?: (label: string, run: () => void) => void;
  hideTabs?: boolean;
};

const MODULE_META: Array<{
  key: WorkspaceModuleKey;
  label: string;
  addLabel: string;
}> = [
  { key: "chapter", label: "Chapter", addLabel: "Add Chapter" },
  { key: "plan", label: "Plan", addLabel: "Add Plan" },
  { key: "vault", label: "Vault", addLabel: "Add Vault" },
  { key: "finance", label: "Finance", addLabel: "Add Finance" },
];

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
  activeModule,
  title,
  country,
  startDate,
  endDate,
  category,
  links,
  backHref = "/dashboard",
  backLabel = "← Home",
  ownerDisplayName,
  defaultBaseCurrency = "SGD",
  extraActions,
  onShare,
  onSharePrefetch,
  onNavigate,
  hideTabs = false,
}: UnifiedWorkspaceHeaderProps) {
  const router = useRouter();
  const online = useOnlineStatus();

  const packId = computePackId(links);
  const canSaveOffline = activeModule !== "chapter" && Boolean(packId);

  const [savedPack, setSavedPack] = useState<TripPackRecord | null>(null);
  const activeSavedPack =
    packId && savedPack?.packId === packId ? savedPack : null;
  const [offlineSyncing, setOfflineSyncing] = useState(false);
  const [offlineProgress, setOfflineProgress] = useState("");
  const [offlineError, setOfflineError] = useState("");

  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMounted, setShareMounted] = useState(false);
  const [creatingModule, setCreatingModule] =
    useState<WorkspaceModuleKey | null>(null);
  const [addError, setAddError] = useState("");
  const addMenuRef = useRef<HTMLDivElement>(null);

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
    if (!addMenuOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (
        addMenuRef.current &&
        !addMenuRef.current.contains(event.target as Node)
      ) {
        setAddMenuOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAddMenuOpen(false);
    };
    document.addEventListener("mousedown", handleOutside);
    window.addEventListener("keydown", handleKey);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      window.removeEventListener("keydown", handleKey);
    };
  }, [addMenuOpen]);

  const dateRangeLabel =
    startDate || endDate
      ? formatDateRange(startDate ?? null, endDate ?? null, "")
      : "";
  const metaText = [country || null, dateRangeLabel || null, category || null]
    .filter(Boolean)
    .join(" · ");

  function getHrefForModule(key: WorkspaceModuleKey): string | null {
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

  const linkedModules = MODULE_META.filter(
    (m) => m.key === activeModule || Boolean(getHrefForModule(m.key)),
  );
  const missingModules = MODULE_META.filter(
    (m) => m.key !== activeModule && !getHrefForModule(m.key),
  );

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
    if (creatingModule || !online) return;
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
          const memberName = ownerDisplayName?.trim() || "Me";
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

  return (
    <header
      className="unified-ws-header"
      aria-label="Trip workspace header"
    >
      <div className="unified-ws-top-row">
        <div className="unified-ws-identity-col">
          {onNavigate ? (
            <button
              type="button"
              className="unified-ws-back-link"
              onClick={() => navigateWithGuard("Home", backHref)}
            >
              {backLabel}
            </button>
          ) : (
            <Link href={backHref} className="unified-ws-back-link">
              {backLabel}
            </Link>
          )}
          <h1 className="unified-ws-title">{title.trim() || "Untitled Trip"}</h1>
          {metaText && <p className="unified-ws-meta">{metaText}</p>}
        </div>

        <div className="unified-ws-actions-col">
          {extraActions}

          {canSaveOffline && (
            <button
              type="button"
              className={`unified-ws-offline-btn ${activeSavedPack ? "is-ready" : ""}`}
              disabled={offlineSyncing || !online}
              title={
                !online
                  ? "Reconnect to refresh offline pack"
                  : activeSavedPack
                    ? `${formatSyncedAge(activeSavedPack.savedAt)} · Click to refresh`
                    : "Save Plan, Vault, and Finance for offline access"
              }
              onClick={() => void handleSaveOffline()}
            >
              <svg
                viewBox="0 0 16 16"
                width="13"
                height="13"
                aria-hidden="true"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                {activeSavedPack ? (
                  <path d="M3.2 8.4 6.4 11.6 12.8 4.8" />
                ) : (
                  <path d="M8 2.5v7.5m0 0-2.8-2.8M8 10l2.8-2.8M3 13h10" />
                )}
              </svg>
              <span>
                {offlineSyncing
                  ? offlineProgress || "Saving..."
                  : activeSavedPack
                    ? "Offline Ready"
                    : "Save Offline"}
              </span>
            </button>
          )}

          {(onShare ||
            Boolean(
              links.chapterId || links.planId || links.vaultId || links.trackerId,
            )) && (
            <button
              type="button"
              className="unified-ws-share-btn"
              onMouseEnter={() => {
                void loadUnifiedShareModal();
                onSharePrefetch?.();
              }}
              onFocus={() => {
                void loadUnifiedShareModal();
                onSharePrefetch?.();
              }}
              onClick={() => {
                setShareMounted(true);
                setShareOpen(true);
              }}
            >
              Share
            </button>
          )}
        </div>
      </div>

      {(offlineError || addError) && (
        <p className="unified-ws-error" role="alert">
          {offlineError || addError}
        </p>
      )}

      {!hideTabs && (
        <nav className="unified-ws-tabbar" aria-label="Trip modules">
          <div className="unified-ws-tabs" role="tablist">
            {linkedModules.map((mod) => {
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
            })}
          </div>

          {missingModules.length > 0 && (
            <div className="unified-ws-add-wrap" ref={addMenuRef}>
              <button
                type="button"
                className={`unified-ws-add-btn ${addMenuOpen ? "is-open" : ""}`}
                aria-expanded={addMenuOpen}
                aria-haspopup="menu"
                disabled={Boolean(creatingModule) || !online}
                title={!online ? "Reconnect to add a tool" : undefined}
                onClick={() => setAddMenuOpen((open) => !open)}
              >
                {creatingModule
                  ? `Adding ${
                      MODULE_META.find((m) => m.key === creatingModule)?.label ??
                      "tool"
                    }...`
                  : "+ Add tool"}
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

      {shareMounted && shareOpen && (
        <UnifiedShareModal
          title={title}
          links={links}
          onClose={() => setShareOpen(false)}
        />
      )}
    </header>
  );
}
