"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import BrandMark from "@/components/BrandMark";
import { useOnlineStatus } from "@/components/OfflineProvider";
import QuickCurrencyConverter from "@/components/QuickCurrencyConverter";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import VaultBookingCard from "@/components/VaultBookingCard";
import WorkspaceMenu from "@/components/WorkspaceMenu";
import type { AvailableOfflinePack } from "@/app/api/offline/packs/route";
import {
  readStoredPreferredCurrency,
  readStoredQuickForeignCurrency,
  saveCurrencyPreferences,
} from "@/lib/financeClientRates";
import {
  calculateSettlementSplits,
  computeBalancesAndSettlements,
  formatMinorAmount,
} from "@/lib/financeMath";
import type { ExpenseEntry, ExpenseTrackerDetail } from "@/lib/finance-types";
import {
  loadExpenseEntryModal,
  loadVaultDriverCardModal,
  loadVaultEmailViewerModal,
  loadVaultTicketViewerModal,
} from "@/lib/lazy-modals";
import {
  deleteFinanceOutboxItem,
  getFinanceSnapshot,
  getPlanSnapshot,
  getTripPack,
  getVaultSnapshot,
  listAllFinanceOutboxItems,
  listFinanceOutboxForScope,
  listTripPacks,
  putFinanceOutboxItem,
  resetOfflineStorage,
  type FinanceOutboxItem,
  type TripPackRecord,
} from "@/lib/offline/db";
import {
  OfflinePackStepError,
  createSafeUuid,
  fetchWithTimeout,
} from "@/lib/offline/fetchUtils";
import { syncFinanceOutboxForScope } from "@/lib/offline/financeSync";
import { downloadTripPack, removeTripPack } from "@/lib/offline/packDownload";
import {
  cacheOfflineUrls,
  getOfflineEnvironmentDiagnostics,
  isIosSafariNonStandalone,
} from "@/lib/offline/registerSw";
import type { PlanDetail } from "@/lib/plan-types";
import { formatBytes } from "@/lib/quotas";
import {
  VAULT_CATEGORIES,
  VAULT_CATEGORY_LABELS,
  VAULT_STATUS_LABELS,
  buildVaultMapLink,
  formatFreeCancelCountdown,
  formatVaultDateTime,
  formatVaultDayHeading,
  formatVaultDayKey,
  type VaultBooking,
  type VaultBookingCategory,
  type VaultDetail,
} from "@/lib/vault-types";

const VaultDriverCardModal = dynamic(loadVaultDriverCardModal, { ssr: false });
const VaultTicketViewerModal = dynamic(loadVaultTicketViewerModal, {
  ssr: false,
});
const VaultEmailViewerModal = dynamic(loadVaultEmailViewerModal, {
  ssr: false,
});
const ExpenseEntryModal = dynamic(loadExpenseEntryModal, { ssr: false });

function formatSavedStamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

function formatDetailKey(key: string): string {
  return key
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

function createOfflineTxId(): string {
  return createSafeUuid();
}

interface PackDownloadErrorInfo {
  step: string;
  reason: string;
  rawName: string;
  rawMessage: string;
}

function isStorageRelatedError(error: PackDownloadErrorInfo): boolean {
  const combined =
    `${error.step} ${error.reason} ${error.rawMessage}`.toLowerCase();
  return (
    combined.includes("storage") ||
    combined.includes("indexeddb") ||
    combined.includes("database") ||
    combined.includes("blocked") ||
    combined.includes("quota") ||
    combined.includes("saving ")
  );
}

function OfflinePackErrorBox({
  error,
  disabled,
  resettingStorage,
  expanded,
  onToggleDetails,
  onRetry,
  onResetStorage,
}: {
  error: PackDownloadErrorInfo;
  disabled: boolean;
  resettingStorage: boolean;
  expanded: boolean;
  onToggleDetails: () => void;
  onRetry: () => void;
  onResetStorage: () => void;
}) {
  const diag = expanded ? getOfflineEnvironmentDiagnostics() : null;
  const showResetStorage = isStorageRelatedError(error);

  return (
    <div className="offline-pack-error-box" role="alert">
      <p className="offline-pack-error-msg">
        Stopped at: {error.step} · {error.reason}
      </p>
      <div className="offline-pack-error-actions">
        <button
          type="button"
          className="plan-secondary-button offline-pack-error-btn"
          disabled={disabled || resettingStorage}
          onClick={onRetry}
        >
          Retry
        </button>
        {showResetStorage && (
          <button
            type="button"
            className="plan-secondary-button offline-pack-error-btn"
            disabled={disabled || resettingStorage}
            onClick={onResetStorage}
          >
            {resettingStorage ? "Resetting..." : "Reset offline storage"}
          </button>
        )}
        <button
          type="button"
          className="offline-pack-details-toggle"
          aria-expanded={expanded}
          onClick={onToggleDetails}
        >
          {expanded ? "Hide details" : "Details"}
        </button>
      </div>
      {expanded && diag && (
        <dl className="offline-pack-error-details">
          <div>
            <dt>Service Worker</dt>
            <dd>
              {diag.serviceWorkerSupported
                ? diag.serviceWorkerControlled
                  ? "Active (controlled)"
                  : "Supported (not yet controlling)"
                : "Not supported"}
            </dd>
          </div>
          <div>
            <dt>IndexedDB</dt>
            <dd>{diag.indexedDbSupported ? "Available" : "Unavailable"}</dd>
          </div>
          <div>
            <dt>Network</dt>
            <dd>{diag.online ? "Online" : "Offline"}</dd>
          </div>
          <div>
            <dt>Raw error</dt>
            <dd>
              {error.rawName}: {error.rawMessage}
            </dd>
          </div>
        </dl>
      )}
    </div>
  );
}

const HOME_SCREEN_TIP_DISMISSED_KEY = "hiplah_offline_a2hs_tip_dismissed";

function parseReaderTabParam(raw: string | null): ReaderTab | null {
  if (raw === "plan" || raw === "vault" || raw === "finance" || raw === "fx") {
    return raw;
  }
  return null;
}

export default function OfflinePacksClient() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tripPackId = searchParams.get("trip") ?? searchParams.get("pack");
  const initialTab = parseReaderTabParam(searchParams.get("tab"));
  const online = useOnlineStatus();

  const [preferredCurrency, setPreferredCurrency] = useState<string>(() =>
    readStoredPreferredCurrency("USD"),
  );
  const [quickForeignCurrency] = useState<string | null>(() =>
    readStoredQuickForeignCurrency(null),
  );
  const [showHomeScreenTip, setShowHomeScreenTip] = useState(false);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const nav = navigator as Navigator & { standalone?: boolean };
        const isStandalone =
          Boolean(
            window.matchMedia &&
              window.matchMedia("(display-mode: standalone)").matches,
          ) || nav.standalone === true;
        const dismissed =
          window.localStorage.getItem(HOME_SCREEN_TIP_DISMISSED_KEY) === "1";
        setShowHomeScreenTip(!isStandalone && !dismissed);
      } catch {
        setShowHomeScreenTip(isIosSafariNonStandalone());
      }
    });
    return () => {
      active = false;
    };
  }, []);

  // Warm /offline + its static JS/CSS chunks + /pdf.worker.min.mjs whenever user opens /offline online
  useEffect(() => {
    if (online) {
      void cacheOfflineUrls(["/offline", "/pdf.worker.min.mjs"]);
    }
  }, [online]);

  function handleDismissHomeScreenTip() {
    setShowHomeScreenTip(false);
    try {
      window.localStorage.setItem(HOME_SCREEN_TIP_DISMISSED_KEY, "1");
    } catch {
      // ignore storage quota errors
    }
  }

  function handlePreferredCurrencyChange(next: string) {
    setPreferredCurrency(next);
    void saveCurrencyPreferences({ preferred_currency: next });
  }

  if (tripPackId) {
    return (
      <OfflineTripReader
        packId={tripPackId}
        initialTab={initialTab}
        online={online}
        preferredCurrency={preferredCurrency}
        quickForeignCurrency={quickForeignCurrency}
        onBack={() => router.push("/offline")}
      />
    );
  }

  return (
    <OfflinePacksHub
      online={online}
      preferredCurrency={preferredCurrency}
      quickForeignCurrency={quickForeignCurrency}
      showHomeScreenTip={showHomeScreenTip}
      onDismissHomeScreenTip={handleDismissHomeScreenTip}
      onPreferredCurrencyChange={handlePreferredCurrencyChange}
      onOpenPack={(packId) =>
        router.push(`/offline?trip=${encodeURIComponent(packId)}`)
      }
    />
  );
}

/* ==========================================================================
   Mode A: Offline Packs Hub (/offline)
   ========================================================================== */

function OfflinePacksHub({
  online,
  preferredCurrency,
  quickForeignCurrency,
  showHomeScreenTip,
  onDismissHomeScreenTip,
  onPreferredCurrencyChange,
  onOpenPack,
}: {
  online: boolean;
  preferredCurrency: string;
  quickForeignCurrency: string | null;
  showHomeScreenTip: boolean;
  onDismissHomeScreenTip: () => void;
  onPreferredCurrencyChange: (code: string) => void;
  onOpenPack: (packId: string) => void;
}) {
  const [downloadedPacks, setDownloadedPacks] = useState<TripPackRecord[]>([]);
  const [availablePacks, setAvailablePacks] = useState<AvailableOfflinePack[]>(
    [],
  );
  const [loadingDownloaded, setLoadingDownloaded] = useState(true);
  const [loadingAvailable, setLoadingAvailable] = useState(false);
  const [needsSignIn, setNeedsSignIn] = useState(false);
  const [busyPackId, setBusyPackId] = useState<string | null>(null);
  const [progressLabel, setProgressLabel] = useState<string>("");
  const [copiedPackId, setCopiedPackId] = useState<string | null>(null);
  const [pendingByTracker, setPendingByTracker] = useState<Map<string, number>>(
    () => new Map(),
  );
  const [syncingTrackerId, setSyncingTrackerId] = useState<string | null>(null);
  const [packErrors, setPackErrors] = useState<
    Record<string, PackDownloadErrorInfo>
  >({});
  const [expandedErrorPackId, setExpandedErrorPackId] = useState<string | null>(
    null,
  );
  const [resettingStorage, setResettingStorage] = useState(false);
  const [resetNotice, setResetNotice] = useState("");

  const refreshLocalState = useCallback(async () => {
    const [packs, outbox] = await Promise.all([
      listTripPacks(),
      listAllFinanceOutboxItems(),
    ]);
    packs.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
    setDownloadedPacks(packs);
    const counts = new Map<string, number>();
    for (const item of outbox) {
      counts.set(item.trackerId, (counts.get(item.trackerId) ?? 0) + 1);
    }
    setPendingByTracker(counts);
    setLoadingDownloaded(false);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all([listTripPacks(), listAllFinanceOutboxItems()]).then(
      ([packs, outbox]) => {
        if (!active) return;
        packs.sort((a, b) => b.savedAt.localeCompare(a.savedAt));
        setDownloadedPacks(packs);
        const counts = new Map<string, number>();
        for (const item of outbox) {
          counts.set(item.trackerId, (counts.get(item.trackerId) ?? 0) + 1);
        }
        setPendingByTracker(counts);
        setLoadingDownloaded(false);
      },
    );
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!online) return;
    let active = true;
    queueMicrotask(() => {
      if (active) setLoadingAvailable(true);
    });
    void fetchWithTimeout(
      "/api/offline/packs",
      { credentials: "include", cache: "no-store" },
      20_000,
    )
      .then(async (res) => {
        if (!active) return;
        if (res.status === 401) {
          setNeedsSignIn(true);
          return;
        }
        if (!res.ok) return;
        const contentType = (
          res.headers.get("content-type") || ""
        ).toLowerCase();
        if (!contentType.includes("application/json")) return;
        const payload = (await res.json()) as {
          packs?: AvailableOfflinePack[];
        };
        setNeedsSignIn(false);
        setAvailablePacks(payload.packs ?? []);
      })
      .catch(() => {
        // Ignore network errors cleanly
      })
      .finally(() => {
        if (active) setLoadingAvailable(false);
      });
    return () => {
      active = false;
    };
  }, [online]);

  const downloadedIds = useMemo(
    () => new Set(downloadedPacks.map((p) => p.packId)),
    [downloadedPacks],
  );
  const notYetDownloaded = useMemo(
    () => availablePacks.filter((p) => !downloadedIds.has(p.packId)),
    [availablePacks, downloadedIds],
  );

  async function handleDownload(pack: AvailableOfflinePack | TripPackRecord) {
    if (busyPackId || !online) return;
    setBusyPackId(pack.packId);
    setProgressLabel("Preparing pack...");
    setResetNotice("");
    setPackErrors((prev) => {
      if (!prev[pack.packId]) return prev;
      const next = { ...prev };
      delete next[pack.packId];
      return next;
    });
    if (expandedErrorPackId === pack.packId) {
      setExpandedErrorPackId(null);
    }
    try {
      await downloadTripPack(pack, (label) => setProgressLabel(label));
      await refreshLocalState();
    } catch (err) {
      const stepErr =
        err instanceof OfflinePackStepError
          ? err
          : new OfflinePackStepError(
              "Downloading pack",
              err,
              "Unable to download offline pack.",
            );
      setPackErrors((prev) => ({
        ...prev,
        [pack.packId]: {
          step: stepErr.step,
          reason: stepErr.reason,
          rawName: stepErr.rawName,
          rawMessage: stepErr.rawMessage,
        },
      }));
    } finally {
      setBusyPackId(null);
      setProgressLabel("");
    }
  }

  async function handleResetOfflineStorage() {
    if (resettingStorage || busyPackId) return;
    setResettingStorage(true);
    setResetNotice("");
    try {
      await resetOfflineStorage();
      setPackErrors({});
      setExpandedErrorPackId(null);
      await refreshLocalState();
      setResetNotice("Offline storage reset. Tap Download offline to try again.");
    } finally {
      setResettingStorage(false);
    }
  }

  async function handleRemove(pack: TripPackRecord) {
    if (busyPackId) return;
    setBusyPackId(pack.packId);
    try {
      await removeTripPack(pack);
      await refreshLocalState();
    } finally {
      setBusyPackId(null);
    }
  }

  async function handleCopyOfflineLink(packId: string) {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/offline?trip=${encodeURIComponent(packId)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedPackId(packId);
      window.setTimeout(() => setCopiedPackId(null), 2200);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function handleSyncPackExpenses(trackerId: string) {
    if (syncingTrackerId || !online) return;
    setSyncingTrackerId(trackerId);
    try {
      await syncFinanceOutboxForScope(`owner:${trackerId}`);
      await refreshLocalState();
    } finally {
      setSyncingTrackerId(null);
    }
  }

  return (
    <main className="plan-shell finance-shell offline-shell">
      <header className="dashboard-header plan-dashboard-header">
        <Link
          className="auth-brand"
          href={online ? "/dashboard" : "/offline"}
          aria-label="hiplah home"
        >
          <BrandMark />
          <span>hiplah</span>
        </Link>
        <nav className="dashboard-nav-links" aria-label="Offline navigation">
          {online ? (
            <WorkspaceMenu />
          ) : (
            <span className="offline-header-pill">Offline mode</span>
          )}
        </nav>
      </header>

      <section
        className="finance-converter-section finance-converter-top"
        aria-label="Quick currency converter"
      >
        <div className="finance-converter-top-head">
          <div className="finance-converter-top-title">
            <span className="plan-kicker">QUICK FX</span>
            <strong>Currency Converter</strong>
          </div>
          <span className="finance-converter-base-note">
            Base currency: {preferredCurrency}
          </span>
        </div>

        <QuickCurrencyConverter
          baseCurrency={preferredCurrency}
          initialForeignCurrency={quickForeignCurrency}
          onBaseCurrencyChange={onPreferredCurrencyChange}
          compact
        />
      </section>

      <div className="dashboard-title-row plan-hub-title-row offline-hub-title-row">
        <section className="dashboard-title">
          <h1>Offline Packs</h1>
          <div className="dashboard-count-row">
            <p className="dashboard-heading-count">
              {downloadedPacks.length}{" "}
              {downloadedPacks.length === 1
                ? "downloaded pack"
                : "downloaded packs"}
              {!online ? " · Airplane mode ready" : ""}
            </p>
          </div>
        </section>
      </div>

      {resetNotice && (
        <div className="offline-container">
          <p className="vault-hint" role="status">
            {resetNotice}
          </p>
        </div>
      )}

      <section className="offline-container" aria-label="Downloaded offline packs">
        <span className="vault-section-kicker">DOWNLOADED ON THIS DEVICE</span>

        {loadingDownloaded ? (
          <p className="vault-hint">Checking saved packs...</p>
        ) : downloadedPacks.length === 0 ? (
          <div className="offline-empty-box">
            <h2>No offline packs downloaded yet</h2>
            <p>
              {online
                ? "Download a Trip Pack below before your flight to access your Plan, Vault PNR codes, taxi cards, ticket PDFs, and Expense Tracker in airplane mode."
                : "Connect to the internet and download a Trip Pack here before traveling."}
            </p>
          </div>
        ) : (
          <div className="offline-pack-grid">
            {downloadedPacks.map((pack) => {
              const isBusy = busyPackId === pack.packId;
              const pendingCount = pack.trackerId
                ? pendingByTracker.get(pack.trackerId) ?? 0
                : 0;
              const bookingCount = pack.summary.vaultBookings ?? 0;
              const fileCount = pack.summary.vaultFiles ?? 0;
              const dayCount = pack.summary.planDays ?? 0;
              const moduleLabels = [
                pack.planId
                  ? `Plan · ${dayCount} ${dayCount === 1 ? "day" : "days"}`
                  : null,
                pack.vaultId
                  ? `Vault · ${bookingCount} ${
                      bookingCount === 1 ? "booking" : "bookings"
                    } · ${fileCount} ${fileCount === 1 ? "file" : "files"}`
                  : null,
                pack.trackerId
                  ? `Finance · ${pack.summary.financeCurrency ?? "USD"}`
                  : null,
              ].filter(Boolean);

              return (
                <article key={pack.packId} className="offline-pack-card">
                  <div className="offline-pack-head">
                    <div>
                      <h2>{pack.title}</h2>
                      {(pack.subtitle || pack.dateRange) && (
                        <p className="offline-pack-sub">
                          {[pack.subtitle, pack.dateRange]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                      )}
                    </div>
                    {pendingCount > 0 && (
                      <span className="offline-pending-pill">
                        {pendingCount} pending sync
                      </span>
                    )}
                  </div>

                  <div className="offline-pack-modules">
                    {moduleLabels.map((label) => (
                      <span key={label} className="vault-badge vault-badge-category">
                        {label}
                      </span>
                    ))}
                  </div>

                  <p className="offline-pack-meta">
                    Saved {formatSavedStamp(pack.savedAt)}
                    {pack.totalBytes > 0
                      ? ` · ${formatBytes(pack.totalBytes)}`
                      : ""}
                  </p>

                  <div className="offline-pack-actions-stack">
                    <button
                      type="button"
                      className="plan-primary-button offline-pack-open-btn"
                      onClick={() => onOpenPack(pack.packId)}
                    >
                      Open Offline View
                    </button>

                    {online && pendingCount > 0 && pack.trackerId && (
                      <button
                        type="button"
                        className="plan-secondary-button offline-pack-sync-btn"
                        disabled={syncingTrackerId === pack.trackerId}
                        onClick={() =>
                          void handleSyncPackExpenses(pack.trackerId!)
                        }
                      >
                        {syncingTrackerId === pack.trackerId
                          ? "Syncing expenses..."
                          : `Sync ${pendingCount} ${
                              pendingCount === 1 ? "expense" : "expenses"
                            }`}
                      </button>
                    )}

                    <div
                      className={`offline-pack-utility-row ${
                        online ? "is-three-col" : "is-two-col"
                      }`}
                    >
                      <button
                        type="button"
                        className="offline-pack-utility-btn"
                        onClick={() => void handleCopyOfflineLink(pack.packId)}
                      >
                        {copiedPackId === pack.packId
                          ? "Copied ✓"
                          : "Copy link"}
                      </button>
                      {online && (
                        <button
                          type="button"
                          className="offline-pack-utility-btn"
                          disabled={Boolean(busyPackId)}
                          onClick={() => void handleDownload(pack)}
                        >
                          {isBusy ? progressLabel || "Updating..." : "Update"}
                        </button>
                      )}
                      <button
                        type="button"
                        className="offline-pack-utility-btn offline-pack-remove-btn"
                        disabled={Boolean(busyPackId)}
                        onClick={() => void handleRemove(pack)}
                      >
                        Remove
                      </button>
                    </div>
                  </div>

                  {packErrors[pack.packId] && (
                    <OfflinePackErrorBox
                      error={packErrors[pack.packId]}
                      disabled={Boolean(busyPackId) || !online}
                      resettingStorage={resettingStorage}
                      expanded={expandedErrorPackId === pack.packId}
                      onToggleDetails={() =>
                        setExpandedErrorPackId((cur) =>
                          cur === pack.packId ? null : pack.packId,
                        )
                      }
                      onRetry={() => void handleDownload(pack)}
                      onResetStorage={() => void handleResetOfflineStorage()}
                    />
                  )}

                  <p className="offline-pack-bookmark-tip">
                    Bookmark or save this link on this device to open straight
                    in airplane mode.
                  </p>
                </article>
              );
            })}
          </div>
        )}

        {showHomeScreenTip && (
          <div className="offline-ios-tip offline-a2hs-tip" role="note">
            <span>
              Tip: Add hiplah to your Home Screen so you can open saved trips
              even without signal.{" "}
              <Link href="/install">How to install</Link>
            </span>
            <button
              type="button"
              className="offline-a2hs-dismiss"
              aria-label="Dismiss tip"
              onClick={onDismissHomeScreenTip}
            >
              ×
            </button>
          </div>
        )}
      </section>

      {online && (
        <section
          className="offline-container offline-available-section"
          aria-label="Available to download"
        >
          <span className="vault-section-kicker">AVAILABLE TO DOWNLOAD</span>

          {needsSignIn ? (
            <div className="offline-empty-box">
              <p>
                Sign in to download your Plans, Vault bookings, and Expense
                Trackers for offline access.
              </p>
              <Link href="/login?next=/offline" className="plan-primary-button">
                Sign in
              </Link>
            </div>
          ) : loadingAvailable ? (
            <p className="vault-hint">Loading your trips...</p>
          ) : notYetDownloaded.length === 0 ? (
            <p className="vault-hint">
              {availablePacks.length === 0
                ? "Create a Plan, Vault, or Expense Tracker to download it here."
                : "All of your trips are already downloaded on this device."}
            </p>
          ) : (
            <div className="offline-pack-grid">
              {notYetDownloaded.map((pack) => {
                const isBusy = busyPackId === pack.packId;
                const pillars = [
                  pack.planId ? "Plan" : null,
                  pack.vaultId ? "Vault" : null,
                  pack.trackerId ? "Finance" : null,
                ].filter(Boolean);

                return (
                  <article key={pack.packId} className="offline-pack-card">
                    <div className="offline-pack-head">
                      <div>
                        <h2>{pack.title}</h2>
                        {(pack.subtitle || pack.dateRange) && (
                          <p className="offline-pack-sub">
                            {[pack.subtitle, pack.dateRange]
                              .filter(Boolean)
                              .join(" · ")}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="offline-pack-modules">
                      {pillars.map((pillar) => (
                        <span
                          key={pillar}
                          className="vault-badge vault-badge-category"
                        >
                          {pillar}
                        </span>
                      ))}
                    </div>

                    <div className="offline-pack-actions-stack">
                      <button
                        type="button"
                        className="plan-primary-button offline-pack-open-btn"
                        disabled={Boolean(busyPackId)}
                        onClick={() => void handleDownload(pack)}
                      >
                        {isBusy
                          ? progressLabel || "Downloading..."
                          : "Download offline"}
                      </button>
                    </div>

                    {packErrors[pack.packId] && (
                      <OfflinePackErrorBox
                        error={packErrors[pack.packId]}
                        disabled={Boolean(busyPackId) || !online}
                        resettingStorage={resettingStorage}
                        expanded={expandedErrorPackId === pack.packId}
                        onToggleDetails={() =>
                          setExpandedErrorPackId((cur) =>
                            cur === pack.packId ? null : pack.packId,
                          )
                        }
                        onRetry={() => void handleDownload(pack)}
                        onResetStorage={() => void handleResetOfflineStorage()}
                      />
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}
    </main>
  );
}

/* ==========================================================================
   Mode B: Sandboxed Offline Trip Reader (/offline?trip=<packId>)
   ========================================================================== */

type ReaderTab = "vault" | "plan" | "finance" | "fx";

function OfflineTripReader({
  packId,
  initialTab,
  online,
  preferredCurrency,
  quickForeignCurrency,
  onBack,
}: {
  packId: string;
  initialTab?: ReaderTab | null;
  online: boolean;
  preferredCurrency: string;
  quickForeignCurrency: string | null;
  onBack: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [pack, setPack] = useState<TripPackRecord | null>(null);
  const [planDetail, setPlanDetail] = useState<PlanDetail | null>(null);
  const [vaultDetail, setVaultDetail] = useState<VaultDetail | null>(null);
  const [financeDetail, setFinanceDetail] =
    useState<ExpenseTrackerDetail | null>(null);
  const [outboxItems, setOutboxItems] = useState<FinanceOutboxItem[]>([]);
  const [activeTab, setActiveTab] = useState<ReaderTab>("vault");
  const [copiedLink, setCopiedLink] = useState(false);
  const [nowMs] = useState(() => Date.now());

  // Vault reader UI state
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | VaultBookingCategory
  >("all");
  const [vaultSearch, setVaultSearch] = useState("");
  const [drawerBooking, setDrawerBooking] = useState<VaultBooking | null>(null);
  const [driverBooking, setDriverBooking] = useState<VaultBooking | null>(null);
  const [emailViewerBooking, setEmailViewerBooking] =
    useState<VaultBooking | null>(null);
  const [ticketViewerState, setTicketViewerState] = useState<{
    booking: VaultBooking;
    attachmentId?: string;
  } | null>(null);
  const [drawerCopied, setDrawerCopied] = useState(false);

  // Finance reader UI state
  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [syncingOutbox, setSyncingOutbox] = useState(false);
  const [settlingKey, setSettlingKey] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const record = await getTripPack(packId);
      if (!active) return;
      if (!record) {
        setPack(null);
        setLoading(false);
        return;
      }
      setPack(record);

      const [planSnap, vaultSnap, finSnap, outbox] = await Promise.all([
        record.planId
          ? getPlanSnapshot<PlanDetail>(`owner:${record.planId}`)
          : Promise.resolve(null),
        record.vaultId
          ? getVaultSnapshot<VaultDetail>(`owner:${record.vaultId}`)
          : Promise.resolve(null),
        record.trackerId
          ? getFinanceSnapshot<ExpenseTrackerDetail>(`owner:${record.trackerId}`)
          : Promise.resolve(null),
        record.trackerId
          ? listFinanceOutboxForScope(`owner:${record.trackerId}`)
          : Promise.resolve([]),
      ]);

      if (!active) return;
      setPlanDetail(planSnap?.payload ?? null);
      setVaultDetail(vaultSnap?.payload ?? null);
      setFinanceDetail(finSnap?.payload ?? null);
      setOutboxItems(
        outbox.sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
      );

      if (initialTab === "vault" && vaultSnap?.payload) setActiveTab("vault");
      else if (initialTab === "plan" && planSnap?.payload) setActiveTab("plan");
      else if (initialTab === "finance" && finSnap?.payload) setActiveTab("finance");
      else if (initialTab === "fx") setActiveTab("fx");
      else if (vaultSnap?.payload) setActiveTab("vault");
      else if (planSnap?.payload) setActiveTab("plan");
      else if (finSnap?.payload) setActiveTab("finance");
      else setActiveTab("fx");
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [initialTab, packId]);

  const financeScopeKey = pack?.trackerId ? `owner:${pack.trackerId}` : null;

  const syncOfflineExpenses = useCallback(async () => {
    if (!financeScopeKey || !pack?.trackerId || syncingOutbox || !navigator.onLine) {
      return;
    }
    setSyncingOutbox(true);
    try {
      const result = await syncFinanceOutboxForScope(financeScopeKey);
      setOutboxItems(result.remainingItems);
      if (result.syncedCount > 0) {
        const res = await fetch(`/api/finance/${pack.trackerId}`, {
          credentials: "include",
          cache: "no-store",
        });
        if (res.ok) {
          const fresh = (await res.json()) as ExpenseTrackerDetail;
          setFinanceDetail(fresh);
        }
      }
    } finally {
      setSyncingOutbox(false);
    }
  }, [financeScopeKey, pack?.trackerId, syncingOutbox]);

  // Auto-sync queued expenses when reconnecting online
  useEffect(() => {
    if (!online || outboxItems.length === 0 || !financeScopeKey) return;
    const timer = window.setTimeout(() => {
      void syncOfflineExpenses();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [financeScopeKey, online, outboxItems.length, syncOfflineExpenses]);

  // Vault derived lists
  const sortedBookings = useMemo(() => {
    const list = vaultDetail?.bookings ?? [];
    return [...list].sort((a, b) => {
      if (a.start_at && b.start_at) {
        const cmp = a.start_at.localeCompare(b.start_at);
        if (cmp !== 0) return cmp;
      } else if (a.start_at) return -1;
      else if (b.start_at) return 1;
      return a.created_at.localeCompare(b.created_at);
    });
  }, [vaultDetail?.bookings]);

  const highlightInfo = useMemo(() => {
    const active = sortedBookings.filter((b) => b.status !== "cancelled");
    const happeningNow = active.find((b) => {
      if (!b.start_at) return false;
      const startMs = new Date(b.start_at).getTime();
      const endMs = b.end_at
        ? new Date(b.end_at).getTime()
        : startMs + 3 * 60 * 60 * 1000;
      return startMs <= nowMs && endMs >= nowMs;
    });
    if (happeningNow) return { booking: happeningNow, label: "HAPPENING NOW" };
    const upNext = active.find(
      (b) => b.start_at && new Date(b.start_at).getTime() > nowMs,
    );
    return upNext ? { booking: upNext, label: "UP NEXT" } : null;
  }, [nowMs, sortedBookings]);

  const freeCancelAlerts = useMemo(() => {
    return sortedBookings
      .filter((b) => b.status !== "cancelled" && b.free_cancel_until)
      .map((b) => ({
        booking: b,
        info: formatFreeCancelCountdown(b.free_cancel_until, b.timezone, nowMs),
      }))
      .filter(
        (
          item,
        ): item is {
          booking: VaultBooking;
          info: NonNullable<ReturnType<typeof formatFreeCancelCountdown>>;
        } => Boolean(item.info && !item.info.expired),
      );
  }, [nowMs, sortedBookings]);

  const filteredBookings = useMemo(() => {
    const q = vaultSearch.trim().toLocaleLowerCase();
    return sortedBookings.filter((b) => {
      if (categoryFilter !== "all" && b.category !== categoryFilter) {
        return false;
      }
      if (q) {
        const haystack = [
          b.title,
          b.provider ?? "",
          b.confirmation_code ?? "",
          b.location_name ?? "",
          b.address ?? "",
          b.local_address ?? "",
        ]
          .join(" ")
          .toLocaleLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [categoryFilter, sortedBookings, vaultSearch]);

  const groupedByDay = useMemo(() => {
    const groups = new Map<string, VaultBooking[]>();
    for (const booking of filteredBookings) {
      const key = formatVaultDayKey(booking.start_at, booking.timezone);
      const list = groups.get(key) ?? [];
      list.push(booking);
      groups.set(key, list);
    }
    return Array.from(groups.entries());
  }, [filteredBookings]);

  // Finance derived balances with pending outbox merged
  const financeMerged = useMemo(() => {
    if (!financeDetail) return null;
    const pendingEntries = outboxItems.map(
      (item) => item.optimisticEntry as unknown as ExpenseEntry,
    );
    const pendingIds = new Set(pendingEntries.map((e) => e.id));
    const entries = [...pendingEntries, ...financeDetail.entries];
    const calc = computeBalancesAndSettlements(
      financeDetail.members.map((m) => m.id),
      entries,
    );
    return {
      entries,
      pendingIds,
      balances: calc.balances,
      settlements: calc.settlements,
      totalSpentMinor: calc.totalSpentMinor,
    };
  }, [financeDetail, outboxItems]);

  const memberNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const m of financeDetail?.members ?? []) {
      map.set(m.id, m.name);
    }
    return map;
  }, [financeDetail?.members]);

  async function handleCopyLink() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/offline?trip=${encodeURIComponent(packId)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  }

  async function handleQueueExpense(queued: {
    clientTxId: string;
    endpointUrl: string;
    body: Record<string, unknown>;
    optimisticEntry: ExpenseEntry;
  }) {
    if (!financeScopeKey || !pack?.trackerId) return;
    const item: FinanceOutboxItem = {
      clientTxId: queued.clientTxId,
      scopeKey: financeScopeKey,
      trackerId: pack.trackerId,
      mode: "owner",
      endpointUrl: queued.endpointUrl,
      method: "POST",
      body: queued.body,
      optimisticEntry: queued.optimisticEntry as unknown as Record<
        string,
        unknown
      >,
      createdAt: new Date().toISOString(),
      status: "pending",
    };
    await putFinanceOutboxItem(item);
    setOutboxItems((prev) => [...prev, item]);
  }

  async function handleRecordOfflineSettlement(
    fromMemberId: string,
    toMemberId: string,
    amountMinor: number,
  ) {
    if (!financeDetail || !financeScopeKey || settlingKey) return;
    const key = `${fromMemberId}:${toMemberId}:${amountMinor}`;
    setSettlingKey(key);
    try {
      const txId = createOfflineTxId();
      const dateStr = new Date().toISOString().slice(0, 10);
      const fromName = memberNameById.get(fromMemberId) ?? "Member";
      const toName = memberNameById.get(toMemberId) ?? "Member";
      const calc = calculateSettlementSplits(
        amountMinor,
        amountMinor,
        fromMemberId,
        toMemberId,
      );
      if ("error" in calc) return;
      const split = calc.splits[0];
      const nowIso = new Date().toISOString();
      await handleQueueExpense({
        clientTxId: txId,
        endpointUrl: `/api/finance/${financeDetail.tracker.id}/entries`,
        body: {
          client_tx_id: txId,
          entry_type: "settlement",
          title: `${fromName} settled with ${toName}`,
          category: "Settlement",
          amount_minor: amountMinor,
          currency: financeDetail.tracker.base_currency,
          fx_rate: 1,
          paid_by_member_id: fromMemberId,
          split_type: "settlement",
          receiver_member_id: toMemberId,
          expense_date: dateStr,
        },
        optimisticEntry: {
          id: `offline:${txId}`,
          tracker_id: financeDetail.tracker.id,
          client_tx_id: txId,
          entry_type: "settlement",
          title: `${fromName} settled with ${toName}`,
          category: "Settlement",
          amount_minor: amountMinor,
          currency: financeDetail.tracker.base_currency,
          fx_rate: 1,
          base_amount_minor: amountMinor,
          paid_by_member_id: fromMemberId,
          split_type: "settlement",
          plan_day_id: null,
          expense_date: dateStr,
          notes: null,
          added_by: null,
          created_at: nowIso,
          updated_at: nowIso,
          splits: [
            {
              id: `offline-split:${txId}:0`,
              entry_id: `offline:${txId}`,
              member_id: split.memberId,
              share_value: null,
              amount_minor: split.amountMinor,
              base_amount_minor: split.baseAmountMinor,
            },
          ],
        },
      });
    } finally {
      setSettlingKey(null);
    }
  }

  async function handleCancelOutbox(clientTxId: string) {
    await deleteFinanceOutboxItem(clientTxId);
    setOutboxItems((prev) => prev.filter((i) => i.clientTxId !== clientTxId));
  }

  if (loading) {
    return (
      <main className="route-loading">Opening offline trip pack...</main>
    );
  }

  if (!pack) {
    return (
      <main className="plan-shell offline-shell">
        <header className="dashboard-header plan-dashboard-header">
          <Link className="auth-brand" href="/offline">
            <BrandMark />
            <span>hiplah</span>
          </Link>
        </header>
        <section className="vault-companion-gate">
          <div className="vault-companion-card">
            <span className="plan-kicker">OFFLINE PACK</span>
            <h1>Pack not found on this device</h1>
            <p className="vault-hint">
              This offline pack is saved only on the device where it was
              downloaded.
            </p>
            <button
              type="button"
              className="plan-primary-button"
              onClick={onBack}
            >
              ← Back to Offline Packs
            </button>
          </div>
        </section>
      </main>
    );
  }

  const vaultScopeKey = pack.vaultId ? `owner:${pack.vaultId}` : undefined;

  return (
    <main className="plan-shell offline-shell">
      <header className="dashboard-header plan-dashboard-header offline-reader-topbar">
        <button
          type="button"
          className="offline-back-btn"
          onClick={onBack}
        >
          ← All Offline Packs
        </button>
        <div className="offline-reader-topbar-right">
          <span className="offline-header-pill">
            {online
              ? `Offline ready · Saved ${formatSavedStamp(pack.savedAt)}`
              : "Offline mode"}
          </span>
          <button
            type="button"
            className="plan-secondary-button vault-small-btn"
            onClick={() => void handleCopyLink()}
          >
            {copiedLink ? "Copied ✓" : "Copy link"}
          </button>
        </div>
      </header>

      <section className="offline-reader-hero">
        <h1>{pack.title}</h1>
        {(pack.subtitle || pack.dateRange) && (
          <p className="vault-hero-meta">
            {[pack.subtitle, pack.dateRange].filter(Boolean).join(" · ")}
          </p>
        )}

        <div className="vault-tab-bar" role="tablist" aria-label="Offline trip views">
          {vaultDetail && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "vault"}
              className={activeTab === "vault" ? "is-active" : ""}
              onClick={() => setActiveTab("vault")}
            >
              Vault ({sortedBookings.length})
            </button>
          )}
          {planDetail && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "plan"}
              className={activeTab === "plan" ? "is-active" : ""}
              onClick={() => setActiveTab("plan")}
            >
              Plan ({planDetail.days.length})
            </button>
          )}
          {financeDetail && (
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "finance"}
              className={activeTab === "finance" ? "is-active" : ""}
              onClick={() => setActiveTab("finance")}
            >
              Finance
              {outboxItems.length > 0 ? ` (${outboxItems.length} pending)` : ""}
            </button>
          )}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "fx"}
            className={activeTab === "fx" ? "is-active" : ""}
            onClick={() => setActiveTab("fx")}
          >
            FX
          </button>
        </div>
      </section>

      {activeTab === "vault" && vaultDetail && (
        <div className="vault-bookings-view">
          {freeCancelAlerts.length > 0 && (
            <section className="vault-alerts-strip">
              <span className="vault-section-kicker">
                FREE CANCELLATION DEADLINES
              </span>
              <ul className="vault-alerts-list">
                {freeCancelAlerts.map(({ booking, info }) => (
                  <li key={booking.id} className="vault-alert-row">
                    <div>
                      <strong>{booking.title}</strong>
                      <span
                        className={info.urgent ? "vault-stat-accent" : undefined}
                      >
                        {" "}
                        · {info.label}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="plan-secondary-button vault-small-btn"
                      onClick={() => setDrawerBooking(booking)}
                    >
                      View
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {highlightInfo && categoryFilter === "all" && !vaultSearch.trim() && (
            <section className="vault-upnext-section">
              <span className="vault-section-kicker">{highlightInfo.label}</span>
              <VaultBookingCard
                booking={highlightInfo.booking}
                highlightLabel={highlightInfo.label}
                onOpenDetails={(b) => setDrawerBooking(b)}
                onOpenDriverCard={(b) => setDriverBooking(b)}
                onOpenTicketViewer={(b) => setTicketViewerState({ booking: b })}
                onOpenEmail={(b) => setEmailViewerBooking(b)}
              />
            </section>
          )}

          <section className="vault-list-toolbar">
            <span className="vault-hub-count">
              {filteredBookings.length}{" "}
              {filteredBookings.length === 1 ? "booking" : "bookings"}
            </span>
            <input
              type="search"
              className="vault-booking-search"
              placeholder="Search PNR, hotel, flight, address..."
              value={vaultSearch}
              onChange={(e) => setVaultSearch(e.target.value)}
            />
          </section>

          <div className="vault-category-strip" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={categoryFilter === "all"}
              className={categoryFilter === "all" ? "is-active" : ""}
              onClick={() => setCategoryFilter("all")}
            >
              All
            </button>
            {VAULT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                role="tab"
                aria-selected={categoryFilter === cat}
                className={categoryFilter === cat ? "is-active" : ""}
                onClick={() => setCategoryFilter(cat)}
              >
                {VAULT_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>

          {groupedByDay.length === 0 ? (
            <section className="plan-empty-card vault-empty-card">
              <h2>
                {sortedBookings.length === 0
                  ? "No bookings saved in this Offline Pack"
                  : "No matching bookings"}
              </h2>
              <p>
                {sortedBookings.length === 0
                  ? "Bookings saved to this Vault will appear here once synced offline."
                  : "Try clearing your search or selecting All categories."}
              </p>
              {sortedBookings.length > 0 && (
                <div className="vault-empty-actions">
                  <button
                    type="button"
                    className="plan-secondary-button vault-empty-reset-btn"
                    onClick={() => {
                      setVaultSearch("");
                      setCategoryFilter("all");
                    }}
                  >
                    Reset filters
                  </button>
                </div>
              )}
            </section>
          ) : (
            <div className="vault-timeline">
              {groupedByDay.map(([dayKey, dayBookings]) => (
                <section key={dayKey} className="vault-day-group">
                  <h2 className="vault-day-heading">
                    {formatVaultDayHeading(dayKey)}
                  </h2>
                  <div className="vault-day-cards">
                    {dayBookings.map((booking) => (
                      <VaultBookingCard
                        key={booking.id}
                        booking={booking}
                        onOpenDetails={(b) => setDrawerBooking(b)}
                        onOpenDriverCard={(b) => setDriverBooking(b)}
                        onOpenTicketViewer={(b) =>
                          setTicketViewerState({ booking: b })
                        }
                        onOpenEmail={(b) => setEmailViewerBooking(b)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      {activeTab === "plan" && planDetail && (
        <div className="offline-container">
          <TripPlanOptionCView
            plan={planDetail.plan}
            days={planDetail.days}
            stops={planDetail.stops}
          />
        </div>
      )}

      {activeTab === "finance" && financeDetail && financeMerged && (
        <div className="offline-container offline-finance-view">
          <div className="offline-finance-toolbar">
            <div>
              <span className="vault-section-kicker">TOTAL SPENT</span>
              <strong className="offline-finance-total">
                {formatMinorAmount(
                  financeMerged.totalSpentMinor,
                  financeDetail.tracker.base_currency,
                )}
              </strong>
            </div>
            <div className="offline-pack-actions">
              {online && outboxItems.length > 0 && (
                <button
                  type="button"
                  className="plan-secondary-button"
                  disabled={syncingOutbox}
                  onClick={() => void syncOfflineExpenses()}
                >
                  {syncingOutbox
                    ? "Syncing..."
                    : `Sync now (${outboxItems.length})`}
                </button>
              )}
              <button
                type="button"
                className="plan-primary-button"
                onClick={() => setExpenseModalOpen(true)}
              >
                + Add Expense
              </button>
            </div>
          </div>

          {outboxItems.length > 0 && (
            <div className="offline-status-banner" role="status">
              <div className="offline-status-banner-copy">
                {outboxItems.length}{" "}
                {outboxItems.length === 1
                  ? "expense queued offline"
                  : "expenses queued offline"}{" "}
                · Will sync automatically when online
              </div>
            </div>
          )}

          {financeMerged.settlements.length > 0 && (
            <section className="offline-finance-block">
              <span className="vault-section-kicker">
                SUGGESTED SETTLEMENTS
              </span>
              <div className="finance-settlement-list">
                {financeMerged.settlements.map((s) => {
                  const fromName = memberNameById.get(s.fromMemberId) ?? "Member";
                  const toName = memberNameById.get(s.toMemberId) ?? "Member";
                  const key = `${s.fromMemberId}:${s.toMemberId}:${s.amountMinor}`;
                  return (
                    <div key={key} className="finance-settlement-row">
                      <span>
                        <strong>{fromName}</strong> pays{" "}
                        <strong>{toName}</strong>{" "}
                        {formatMinorAmount(
                          s.amountMinor,
                          financeDetail.tracker.base_currency,
                        )}
                      </span>
                      <button
                        type="button"
                        className="plan-secondary-button vault-small-btn"
                        disabled={settlingKey === key}
                        onClick={() =>
                          void handleRecordOfflineSettlement(
                            s.fromMemberId,
                            s.toMemberId,
                            s.amountMinor,
                          )
                        }
                      >
                        Record settlement
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          <section className="offline-finance-block">
            <span className="vault-section-kicker">
              EXPENSES ({financeMerged.entries.length})
            </span>
            <div className="finance-entry-list">
              {financeMerged.entries.map((entry) => {
                const isPending = financeMerged.pendingIds.has(entry.id);
                const payerName =
                  memberNameById.get(entry.paid_by_member_id) ?? "Member";
                return (
                  <div
                    key={entry.id}
                    className={`finance-entry-row ${
                      entry.entry_type === "settlement" ? "is-settlement" : ""
                    }`}
                  >
                    <div className="finance-entry-main">
                      <div className="finance-entry-top">
                        <span className="finance-category-pill">
                          {entry.category}
                        </span>
                        {entry.expense_date && (
                          <span className="finance-entry-date">
                            {entry.expense_date}
                          </span>
                        )}
                        {isPending && (
                          <span className="offline-pending-pill">
                            Pending sync
                          </span>
                        )}
                      </div>
                      <h3>{entry.title}</h3>
                      <p className="finance-entry-meta">
                        Paid by <strong>{payerName}</strong>
                      </p>
                    </div>
                    <div className="finance-entry-right">
                      <div className="finance-entry-amounts">
                        <strong>
                          {formatMinorAmount(
                            entry.base_amount_minor,
                            financeDetail.tracker.base_currency,
                          )}
                        </strong>
                        {entry.currency !==
                          financeDetail.tracker.base_currency && (
                          <small>
                            {formatMinorAmount(
                              entry.amount_minor,
                              entry.currency,
                            )}
                          </small>
                        )}
                      </div>
                      {isPending && entry.client_tx_id && (
                        <button
                          type="button"
                          className="finance-text-btn is-danger"
                          onClick={() =>
                            void handleCancelOutbox(entry.client_tx_id!)
                          }
                        >
                          Cancel
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      )}

      {activeTab === "fx" && (
        <div className="offline-container">
          <div className="finance-converter-section">
            <div className="finance-converter-top-head">
              <div className="finance-converter-top-title">
                <span className="plan-kicker">QUICK FX</span>
                <strong>Currency Converter</strong>
              </div>
              <span className="finance-converter-base-note">
                Base:{" "}
                {financeDetail?.tracker.base_currency ?? preferredCurrency}
              </span>
            </div>
            <QuickCurrencyConverter
              baseCurrency={
                financeDetail?.tracker.base_currency ?? preferredCurrency
              }
              initialForeignCurrency={quickForeignCurrency}
              customRates={financeDetail?.tracker.fx_rates}
              compact
            />
          </div>
        </div>
      )}

      {drawerBooking && (
        <div
          className="vault-drawer-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setDrawerBooking(null);
          }}
        >
          <aside
            className="vault-drawer"
            role="dialog"
            aria-modal="true"
            aria-labelledby="offline-drawer-title"
          >
            <header className="vault-drawer-header">
              <div>
                <p className="plan-kicker">
                  {VAULT_CATEGORY_LABELS[drawerBooking.category].toUpperCase()} ·{" "}
                  {VAULT_STATUS_LABELS[drawerBooking.status].toUpperCase()}
                </p>
                <h2 id="offline-drawer-title">{drawerBooking.title}</h2>
                {drawerBooking.provider && (
                  <p className="vault-drawer-provider">
                    {drawerBooking.provider}
                  </p>
                )}
              </div>
              <button
                type="button"
                className="plan-icon-button"
                onClick={() => setDrawerBooking(null)}
              >
                Close
              </button>
            </header>

            <div className="vault-drawer-body">
              {drawerBooking.confirmation_code && (
                <div className="vault-pnr-bar">
                  <div className="vault-pnr-copy-group">
                    <span className="vault-pnr-label">CONF / PNR</span>
                    <code className="vault-pnr-code">
                      {drawerBooking.confirmation_code}
                    </code>
                  </div>
                  <button
                    type="button"
                    className={`vault-pnr-copy-btn ${
                      drawerCopied ? "is-copied" : ""
                    }`}
                    onClick={async () => {
                      await navigator.clipboard
                        .writeText(drawerBooking.confirmation_code!)
                        .catch(() => {});
                      setDrawerCopied(true);
                      window.setTimeout(() => setDrawerCopied(false), 2000);
                    }}
                  >
                    {drawerCopied ? "Copied ✓" : "Copy"}
                  </button>
                </div>
              )}

              <div className="vault-drawer-section">
                <span className="vault-section-kicker">SCHEDULE & LOCATION</span>
                {drawerBooking.start_at && (
                  <p className="vault-drawer-line">
                    <strong>Start:</strong>{" "}
                    {formatVaultDateTime(
                      drawerBooking.start_at,
                      drawerBooking.timezone,
                      { allDay: drawerBooking.all_day, includeYear: true },
                    )}
                  </p>
                )}
                {drawerBooking.end_at && (
                  <p className="vault-drawer-line">
                    <strong>End:</strong>{" "}
                    {formatVaultDateTime(
                      drawerBooking.end_at,
                      drawerBooking.end_timezone ?? drawerBooking.timezone,
                      { allDay: drawerBooking.all_day, includeYear: true },
                    )}
                  </p>
                )}
                {drawerBooking.location_name && (
                  <p className="vault-drawer-line">
                    <strong>Place:</strong> {drawerBooking.location_name}
                  </p>
                )}
                {drawerBooking.address && (
                  <p className="vault-drawer-line">
                    <strong>Address:</strong> {drawerBooking.address}
                  </p>
                )}
                {drawerBooking.local_address && (
                  <p className="vault-drawer-line">
                    <strong>Local address:</strong>{" "}
                    {drawerBooking.local_address}
                  </p>
                )}
                <div className="vault-drawer-quick-links">
                  {(drawerBooking.local_address || drawerBooking.address) && (
                    <button
                      type="button"
                      className="plan-secondary-button"
                      onClick={() => setDriverBooking(drawerBooking)}
                    >
                      Show to Driver
                    </button>
                  )}
                  {buildVaultMapLink(drawerBooking) && (
                    <a
                      href={buildVaultMapLink(drawerBooking)!}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="plan-secondary-button"
                    >
                      Open Map ↗
                    </a>
                  )}
                </div>
              </div>

              {Object.entries(drawerBooking.details_json).filter(
                ([, v]) => typeof v === "string" && v.trim().length > 0,
              ).length > 0 && (
                <div className="vault-drawer-section">
                  <span className="vault-section-kicker">BOOKING DETAILS</span>
                  <dl className="vault-details-dl">
                    {Object.entries(drawerBooking.details_json)
                      .filter(
                        ([, v]) => typeof v === "string" && v.trim().length > 0,
                      )
                      .map(([k, v]) => (
                        <div key={k} className="vault-details-row">
                          <dt>{formatDetailKey(k)}</dt>
                          <dd>{v}</dd>
                        </div>
                      ))}
                  </dl>
                </div>
              )}

              {(drawerBooking.email_html_snapshot ||
                drawerBooking.email_text_body) && (
                <div className="vault-drawer-section">
                  <span className="vault-section-kicker">FORWARDED EMAIL</span>
                  <div className="vault-email-drawer-actions">
                    <button
                      type="button"
                      className="plan-secondary-button"
                      onClick={() => setEmailViewerBooking(drawerBooking)}
                    >
                      View original email
                    </button>
                  </div>
                </div>
              )}

              {drawerBooking.notes && (
                <div className="vault-drawer-section">
                  <span className="vault-section-kicker">NOTES</span>
                  <p className="vault-drawer-notes">{drawerBooking.notes}</p>
                </div>
              )}

              {drawerBooking.attachments.length > 0 && (
                <div className="vault-drawer-section">
                  <span className="vault-section-kicker">
                    TICKETS & PDFS ({drawerBooking.attachments.length})
                  </span>
                  <ul className="vault-attachment-list">
                    {drawerBooking.attachments.map((att) => (
                      <li key={att.id} className="vault-attachment-item">
                        <div className="vault-attachment-info">
                          <strong>{att.original_filename}</strong>
                          <span>
                            {att.mime_type === "application/pdf"
                              ? "PDF"
                              : "Image"}{" "}
                            · {formatBytes(att.file_size_bytes)}
                          </span>
                        </div>
                        <button
                          type="button"
                          className="plan-secondary-button vault-small-btn"
                          onClick={() =>
                            setTicketViewerState({
                              booking: drawerBooking,
                              attachmentId: att.id,
                            })
                          }
                        >
                          View
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </aside>
        </div>
      )}

      {driverBooking && (
        <VaultDriverCardModal
          booking={driverBooking}
          onClose={() => setDriverBooking(null)}
        />
      )}

      {ticketViewerState && (
        <VaultTicketViewerModal
          booking={ticketViewerState.booking}
          initialAttachmentId={ticketViewerState.attachmentId}
          offlineScopeKey={vaultScopeKey}
          onClose={() => setTicketViewerState(null)}
        />
      )}

      {emailViewerBooking && (
        <VaultEmailViewerModal
          booking={emailViewerBooking}
          onClose={() => setEmailViewerBooking(null)}
        />
      )}

      {expenseModalOpen && financeDetail && (
        <ExpenseEntryModal
          open={expenseModalOpen}
          onClose={() => setExpenseModalOpen(false)}
          trackerId={financeDetail.tracker.id}
          baseCurrency={financeDetail.tracker.base_currency}
          customRates={financeDetail.tracker.fx_rates}
          members={financeDetail.members}
          planDays={financeDetail.plan_days}
          onSaved={({ entry, balances, settlements, total_spent_minor }) => {
            setFinanceDetail((current) =>
              current
                ? {
                    ...current,
                    entries: entry
                      ? [entry, ...current.entries]
                      : current.entries,
                    balances,
                    settlements,
                    total_spent_minor,
                  }
                : current,
            );
          }}
          onQueueOffline={handleQueueExpense}
        />
      )}
    </main>
  );
}
