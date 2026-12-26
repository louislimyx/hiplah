"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import BrandMark from "@/components/BrandMark";
import { useOnlineStatus } from "@/components/OfflineProvider";
import SaveOfflineControl from "@/components/SaveOfflineControl";
import VaultBookingCard from "@/components/VaultBookingCard";
import { clearCompanionScope, getVaultSnapshot } from "@/lib/offline/db";
import {
  removeVaultOffline,
  saveVaultOffline,
} from "@/lib/offline/tripOffline";
import { formatMinorAmount } from "@/lib/financeMath";
import {
  loadVaultDriverCardModal,
  loadVaultEmailViewerModal,
  loadVaultTicketViewerModal,
} from "@/lib/lazy-modals";
import { formatBytes } from "@/lib/quotas";
import {
  VAULT_CATEGORIES,
  VAULT_CATEGORY_LABELS,
  VAULT_STATUS_LABELS,
  bookingHasEmail,
  buildVaultMapLink,
  formatFreeCancelCountdown,
  formatVaultDateTime,
  formatVaultDayHeading,
  formatVaultDayKey,
  type VaultBooking,
  type VaultBookingCategory,
  type VaultCompanionDetail,
} from "@/lib/vault-types";

const VaultDriverCardModal = dynamic(loadVaultDriverCardModal, { ssr: false });
const VaultEmailViewerModal = dynamic(loadVaultEmailViewerModal, {
  ssr: false,
});
const VaultTicketViewerModal = dynamic(loadVaultTicketViewerModal, {
  ssr: false,
});

export type VaultCompanionClientProps = {
  vaultToken: string;
  initialState:
    | { status: "inactive" }
    | { status: "locked"; title: string }
    | { status: "unlocked"; detail: VaultCompanionDetail };
};

function formatDetailKey(key: string): string {
  return key
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export default function VaultCompanionClient({
  vaultToken,
  initialState,
}: VaultCompanionClientProps) {
  const [status, setStatus] = useState<"inactive" | "locked" | "unlocked">(
    initialState.status,
  );
  const [lockedTitle, setLockedTitle] = useState(
    initialState.status === "locked" ? initialState.title : "",
  );
  const [detail, setDetail] = useState<VaultCompanionDetail | null>(
    initialState.status === "unlocked" ? initialState.detail : null,
  );
  const [nowMs] = useState(() => Date.now());

  // PIN unlock state
  const [pinInput, setPinInput] = useState("");
  const [honeypot, setHoneypot] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [unlockError, setUnlockError] = useState("");
  const [locking, setLocking] = useState(false);

  // Unlocked view state
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | VaultBookingCategory
  >("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [drawerBooking, setDrawerBooking] = useState<VaultBooking | null>(null);
  const [emailViewerBooking, setEmailViewerBooking] =
    useState<VaultBooking | null>(null);
  const [driverBooking, setDriverBooking] = useState<VaultBooking | null>(null);
  const [ticketViewerState, setTicketViewerState] = useState<{
    booking: VaultBooking;
    attachmentId?: string;
  } | null>(null);
  const [drawerCopied, setDrawerCopied] = useState(false);

  const attachmentBaseUrl = `/api/vault/companion/${vaultToken}/attachments`;
  const companionScopeKey = `companion:${vaultToken}`;
  const companionRouteUrl = `/vault/${encodeURIComponent(vaultToken)}`;
  const online = useOnlineStatus();
  const [offlineMeta, setOfflineMeta] = useState<{
    savedAt: string;
    attachmentCount: number;
    totalBytes: number;
  } | null>(null);
  const [savingOffline, setSavingOffline] = useState(false);
  const [offlineProgress, setOfflineProgress] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void getVaultSnapshot<VaultCompanionDetail>(companionScopeKey).then(
      (snap) => {
        if (!active || !snap) return;
        setOfflineMeta({
          savedAt: snap.savedAt,
          attachmentCount: snap.attachmentCount,
          totalBytes: snap.totalBytes,
        });
        if (!navigator.onLine && !detail) {
          setDetail(snap.payload);
          setStatus("unlocked");
        }
      },
    );
    return () => {
      active = false;
    };
  }, [companionScopeKey, detail]);

  async function handleSaveCompanionOffline() {
    if (!detail || savingOffline || !online) return;
    setSavingOffline(true);
    setOfflineProgress("Saving...");
    try {
      const result = await saveVaultOffline({
        scopeKey: companionScopeKey,
        vaultId: detail.vault.id,
        mode: "companion",
        title: detail.vault.title,
        routeUrl: companionRouteUrl,
        payload: detail,
        bookings: detail.bookings,
        attachmentBaseUrl,
        onProgress: (done, total) => {
          setOfflineProgress(
            total > 0 ? `Saving ${done}/${total} files...` : "Saving...",
          );
        },
      });
      setOfflineMeta({
        savedAt: new Date().toISOString(),
        attachmentCount: result.attachmentCount,
        totalBytes: result.totalBytes,
      });
    } finally {
      setSavingOffline(false);
      setOfflineProgress(null);
    }
  }

  async function handleRemoveCompanionOffline() {
    await removeVaultOffline(companionScopeKey, companionRouteUrl);
    setOfflineMeta(null);
  }

  const sortedBookings = useMemo(() => {
    const list = detail?.bookings ?? [];
    return [...list].sort((a, b) => {
      if (a.start_at && b.start_at) {
        const cmp = a.start_at.localeCompare(b.start_at);
        if (cmp !== 0) return cmp;
      } else if (a.start_at) {
        return -1;
      } else if (b.start_at) {
        return 1;
      }
      return a.created_at.localeCompare(b.created_at);
    });
  }, [detail?.bookings]);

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
    if (happeningNow) {
      return { booking: happeningNow, label: "HAPPENING NOW" };
    }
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
      )
      .sort((a, b) =>
        (a.booking.free_cancel_until ?? "").localeCompare(
          b.booking.free_cancel_until ?? "",
        ),
      );
  }, [nowMs, sortedBookings]);

  const filteredBookings = useMemo(() => {
    const q = searchQuery.trim().toLocaleLowerCase();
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
          b.notes ?? "",
        ]
          .join(" ")
          .toLocaleLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });
  }, [categoryFilter, searchQuery, sortedBookings]);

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

  async function handleUnlock(event: FormEvent) {
    event.preventDefault();
    if (unlocking) return;
    setUnlocking(true);
    setUnlockError("");
    try {
      const response = await fetch(`/api/vault/companion/${vaultToken}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pinInput.trim(), website: honeypot }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        detail?: VaultCompanionDetail;
        error?: string;
      };
      if (response.status === 404) {
        setStatus("inactive");
        return;
      }
      if (!response.ok || !payload.detail) {
        throw new Error(payload.error ?? "Unable to unlock this vault.");
      }
      setDetail(payload.detail);
      setLockedTitle(payload.detail.vault.title);
      setStatus("unlocked");
      setPinInput("");
    } catch (err) {
      setUnlockError(
        err instanceof Error ? err.message : "Unable to unlock this vault.",
      );
    } finally {
      setUnlocking(false);
    }
  }

  async function handleLock() {
    if (locking) return;
    setLocking(true);
    try {
      await clearCompanionScope(companionScopeKey, companionRouteUrl);
      setOfflineMeta(null);
      await fetch(`/api/vault/companion/${vaultToken}/logout`, {
        method: "POST",
      });
    } finally {
      setDetail(null);
      setDrawerBooking(null);
      setDriverBooking(null);
      setTicketViewerState(null);
      setStatus("locked");
      setLocking(false);
    }
  }

  async function copyDrawerCode() {
    if (!drawerBooking?.confirmation_code) return;
    try {
      await navigator.clipboard.writeText(drawerBooking.confirmation_code);
      setDrawerCopied(true);
      window.setTimeout(() => setDrawerCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  return (
    <main className="plan-shell vault-shell vault-companion-shell">
      <header className="dashboard-header plan-dashboard-header">
        <Link className="auth-brand" href="/" aria-label="hiplah home">
          <BrandMark />
          <span>hiplah</span>
        </Link>
        {status === "unlocked" && (
          <div className="vault-companion-header-right">
            <span className="vault-badge vault-badge-shared">Shared view</span>
            <button
              type="button"
              className="plan-secondary-button vault-small-btn"
              disabled={locking}
              onClick={handleLock}
            >
              {locking ? "Locking..." : "Lock"}
            </button>
          </div>
        )}
      </header>

      {status === "inactive" && (
        <section className="vault-companion-gate">
          <div className="vault-companion-card">
            <span className="plan-kicker">VAULT</span>
            <h1>This vault link is not active</h1>
            <p className="vault-hint">
              The organizer may have disabled companion sharing or reset the
              link. Ask them for the latest link and PIN.
            </p>
          </div>
        </section>
      )}

      {status === "locked" && (
        <section className="vault-companion-gate">
          <div className="vault-companion-card">
            <span className="plan-kicker">SHARED VAULT</span>
            <h1>{lockedTitle || "Protected Vault"}</h1>
            <p className="vault-hint">
              Enter the companion PIN to view shared bookings and ticket files.
            </p>
            <form className="vault-companion-pin-form" onSubmit={handleUnlock}>
              <input
                type="text"
                name="website"
                value={honeypot}
                onChange={(e) => setHoneypot(e.target.value)}
                tabIndex={-1}
                autoComplete="off"
                className="sr-only"
                aria-hidden="true"
              />
              <label className="vault-field">
                <span>Companion PIN</span>
                <input
                  type="password"
                  inputMode="numeric"
                  pattern="\d{4,8}"
                  maxLength={8}
                  required
                  autoFocus
                  placeholder="4 to 8 digits"
                  value={pinInput}
                  onChange={(e) =>
                    setPinInput(e.target.value.replace(/\D/g, "").slice(0, 8))
                  }
                />
              </label>
              {unlockError && (
                <p className="plan-error" role="alert">
                  {unlockError}
                </p>
              )}
              <button
                type="submit"
                className="plan-primary-button"
                disabled={unlocking || pinInput.length < 4}
              >
                {unlocking ? "Unlocking..." : "Unlock Vault"}
              </button>
            </form>
          </div>
        </section>
      )}

      {status === "unlocked" && detail && (
        <div className="vault-bookings-view">
          <section className="vault-workspace-hero">
            <div className="vault-hero-main">
              <div>
                <div className="vault-kicker-row">
                  <span className="plan-kicker">SHARED VAULT</span>
                  <span className="workspace-menu-beta">READ ONLY</span>
                </div>
                <h1>{detail.vault.title}</h1>
                <p className="vault-hero-meta">
                  {[
                    detail.vault.country,
                    detail.vault.start_date
                      ? `${detail.vault.start_date}${
                          detail.vault.end_date &&
                          detail.vault.end_date !== detail.vault.start_date
                            ? ` to ${detail.vault.end_date}`
                            : ""
                        }`
                      : null,
                    `${sortedBookings.length} shared ${
                      sortedBookings.length === 1 ? "booking" : "bookings"
                    }`,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <div className="vault-hero-actions">
                <SaveOfflineControl
                  savedAt={offlineMeta?.savedAt ?? null}
                  fileCount={offlineMeta?.attachmentCount}
                  totalBytes={offlineMeta?.totalBytes}
                  online={online}
                  saving={savingOffline}
                  progressLabel={offlineProgress}
                  onSave={handleSaveCompanionOffline}
                  onRemove={handleRemoveCompanionOffline}
                />
              </div>
            </div>
            {!online && (
              <div className="offline-status-banner" role="status">
                <div className="offline-status-banner-copy">
                  Offline mode
                  {offlineMeta?.savedAt
                    ? ` · Saved ${new Date(
                        offlineMeta.savedAt,
                      ).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}`
                    : ""}{" "}
                  · Viewing saved shared bookings and tickets
                </div>
              </div>
            )}
          </section>

          {freeCancelAlerts.length > 0 && (
            <section
              className="vault-alerts-strip"
              aria-label="Free cancellation deadlines"
            >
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

          {highlightInfo && categoryFilter === "all" && !searchQuery.trim() && (
            <section
              className="vault-upnext-section"
              aria-label="Up next booking"
            >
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

          {sortedBookings.length > 0 && (
            <>
              <section className="vault-list-toolbar" aria-label="Filter bookings">
                <span className="vault-hub-count">
                  {filteredBookings.length}{" "}
                  {filteredBookings.length === 1 ? "booking" : "bookings"}
                </span>
                <input
                  type="search"
                  className="vault-booking-search"
                  placeholder="Search PNR, hotel, address..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </section>

              <div
                className="vault-category-strip"
                role="tablist"
                aria-label="Filter by category"
              >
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
            </>
          )}

          {groupedByDay.length === 0 ? (
            <section className="plan-empty-card vault-empty-card">
              <h2>
                {sortedBookings.length === 0
                  ? "No shared bookings have been added yet."
                  : "No matching bookings"}
              </h2>
              <p>
                {sortedBookings.length === 0
                  ? "Only bookings marked Shared by the organizer appear here."
                  : "Try clearing your search or selecting All categories."}
              </p>
              {sortedBookings.length > 0 && (
                <div className="vault-empty-actions">
                  <button
                    type="button"
                    className="plan-secondary-button vault-empty-reset-btn"
                    onClick={() => {
                      setSearchQuery("");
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
            aria-labelledby="vault-companion-drawer-title"
          >
            <header className="vault-drawer-header">
              <div>
                <p className="plan-kicker">
                  {VAULT_CATEGORY_LABELS[drawerBooking.category].toUpperCase()} ·{" "}
                  {VAULT_STATUS_LABELS[drawerBooking.status].toUpperCase()}
                </p>
                <h2 id="vault-companion-drawer-title">{drawerBooking.title}</h2>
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
                    onClick={copyDrawerCode}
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
                {drawerBooking.amount_minor !== null &&
                  drawerBooking.currency && (
                    <p className="vault-drawer-line">
                      <strong>Total cost:</strong>{" "}
                      {formatMinorAmount(
                        drawerBooking.amount_minor,
                        drawerBooking.currency,
                      )}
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
                      .map(([key, value]) => (
                        <div key={key} className="vault-details-row">
                          <dt>{formatDetailKey(key)}</dt>
                          <dd>{value}</dd>
                        </div>
                      ))}
                  </dl>
                </div>
              )}

              {bookingHasEmail(drawerBooking) && (
                <div className="vault-drawer-section">
                  <span className="vault-section-kicker">FORWARDED EMAIL</span>
                  {drawerBooking.source_email_subject && (
                    <p className="vault-drawer-line">
                      <strong>Subject:</strong>{" "}
                      {drawerBooking.source_email_subject}
                    </p>
                  )}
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
          attachmentBaseUrl={attachmentBaseUrl}
          offlineScopeKey={companionScopeKey}
          onClose={() => setTicketViewerState(null)}
        />
      )}

      {emailViewerBooking && (
        <VaultEmailViewerModal
          booking={emailViewerBooking}
          emailFetchUrl={`/api/vault/companion/${encodeURIComponent(vaultToken)}/bookings/${emailViewerBooking.id}/email`}
          onEmailLoaded={(bookingId, payload) => {
            setDetail((curr) =>
              curr
                ? {
                    ...curr,
                    bookings: curr.bookings.map((b) =>
                      b.id === bookingId
                        ? {
                            ...b,
                            email_text_body: payload.email_text_body,
                            email_html_snapshot: payload.email_html_snapshot,
                          }
                        : b,
                    ),
                  }
                : curr,
            );
            setDrawerBooking((curr) =>
              curr && curr.id === bookingId
                ? {
                    ...curr,
                    email_text_body: payload.email_text_body,
                    email_html_snapshot: payload.email_html_snapshot,
                  }
                : curr,
            );
            setEmailViewerBooking((curr) =>
              curr && curr.id === bookingId
                ? {
                    ...curr,
                    email_text_body: payload.email_text_body,
                    email_html_snapshot: payload.email_html_snapshot,
                  }
                : curr,
            );
          }}
          onClose={() => setEmailViewerBooking(null)}
        />
      )}
    </main>
  );
}
