"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import BulkActionBar from "@/components/BulkActionBar";
import BulkDeleteConfirmModal from "@/components/BulkDeleteConfirmModal";
import CountrySelect from "@/components/CountrySelect";
import DateRangeSelect from "@/components/DateRangeSelect";
import { useOnlineStatus } from "@/components/OfflineProvider";
import UnifiedWorkspaceHeader from "@/components/UnifiedWorkspaceHeader";
import VaultBookingCard from "@/components/VaultBookingCard";
import {
  loadPushToFinanceModal,
  loadPushToPlanModal,
  loadVaultAiImportModal,
  loadVaultBookingDrawer,
  loadVaultBookingModal,
  loadVaultDriverCardModal,
  loadVaultEmailViewerModal,
  loadVaultReviewModal,
  loadVaultTicketViewerModal,
} from "@/lib/lazy-modals";
import type { AccountQuotaUsage } from "@/lib/quotas";
import {
  VAULT_CATEGORIES,
  VAULT_CATEGORY_LABELS,
  formatFreeCancelCountdown,
  formatVaultDayHeading,
  formatVaultDayKey,
  type VaultBooking,
  type VaultBookingCategory,
  type VaultDetail,
  type VaultFinanceTrackerContext,
  type VaultLinkableChapterOption,
  type VaultLinkableFinanceOption,
  type VaultLinkablePlanOption,
  type VaultPlanDayOption,
} from "@/lib/vault-types";

const VaultBookingDrawer = dynamic(loadVaultBookingDrawer, { ssr: false });
const VaultBookingModal = dynamic(loadVaultBookingModal, { ssr: false });
const VaultAiImportModal = dynamic(loadVaultAiImportModal, { ssr: false });
const VaultDriverCardModal = dynamic(loadVaultDriverCardModal, { ssr: false });
const VaultTicketViewerModal = dynamic(loadVaultTicketViewerModal, {
  ssr: false,
});
const VaultEmailViewerModal = dynamic(loadVaultEmailViewerModal, {
  ssr: false,
});
const VaultReviewModal = dynamic(loadVaultReviewModal, { ssr: false });
const PushToPlanModal = dynamic(loadPushToPlanModal, { ssr: false });
const PushToFinanceModal = dynamic(loadPushToFinanceModal, { ssr: false });

export type VaultWorkspaceProps = {
  initialVault: VaultDetail;
  linkedChapterCategory?: string | null;
  linkedPlanDays: VaultPlanDayOption[];
  linkedFinanceContext: VaultFinanceTrackerContext | null;
  availablePlans: VaultLinkablePlanOption[];
  availableFinances: VaultLinkableFinanceOption[];
  availableChapters: VaultLinkableChapterOption[];
  favoriteCountries: string[];
  displayName: string | null;
  username: string | null;
  avatarUrl: string | null;
  email: string | null;
  quota?: AccountQuotaUsage | null;
};

function sortBookingsChronologically(list: VaultBooking[]): VaultBooking[] {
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
}

export default function VaultWorkspace({
  initialVault,
  linkedChapterCategory = null,
  linkedPlanDays,
  linkedFinanceContext,
  availablePlans,
  availableFinances,
  availableChapters,
  favoriteCountries,
  displayName,
  username,
  avatarUrl,
  email,
  quota,
}: VaultWorkspaceProps) {
  const router = useRouter();
  const [vault, setVault] = useState<VaultDetail>(initialVault);
  const [nowMs] = useState(() => Date.now());
  const [activeTab, setActiveTab] = useState<"bookings" | "settings">(
    "bookings",
  );
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | VaultBookingCategory
  >("all");
  const [searchQuery, setSearchQuery] = useState("");

  // Modals & Drawers
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingModalMounted, setBookingModalMounted] = useState(false);
  const [editingBooking, setEditingBooking] = useState<VaultBooking | null>(
    null,
  );
  const [aiModalOpen, setAiModalOpen] = useState(false);
  const [aiModalMounted, setAiModalMounted] = useState(false);
  const [drawerBookingId, setDrawerBookingId] = useState<string | null>(null);
  const [driverBooking, setDriverBooking] = useState<VaultBooking | null>(null);
  const [emailViewerBooking, setEmailViewerBooking] =
    useState<VaultBooking | null>(null);
  const [reviewBooking, setReviewBooking] = useState<VaultBooking | null>(null);
  const [toastMessage, setToastMessage] = useState("");
  const [ticketViewerState, setTicketViewerState] = useState<{
    booking: VaultBooking;
    attachmentId?: string;
  } | null>(null);

  // Inbound email forwarding state
  const [inboundCopied, setInboundCopied] = useState(false);
  const [inboundBusy, setInboundBusy] = useState(false);
  const [inboundError, setInboundError] = useState("");
  const [inboundMessage, setInboundMessage] = useState("");
  const [inboundInfoOpen, setInboundInfoOpen] = useState(false);
  const [confirmRegenerateInbound, setConfirmRegenerateInbound] =
    useState(false);
  const inboundInfoRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!inboundInfoOpen) return;
    function handleOutside(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !inboundInfoRef.current?.contains(event.target)
      ) {
        setInboundInfoOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setInboundInfoOpen(false);
    }
    document.addEventListener("pointerdown", handleOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("pointerdown", handleOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [inboundInfoOpen]);
  const inboundDomain = (process.env.NEXT_PUBLIC_VAULT_INBOUND_DOMAIN ?? "")
    .trim()
    .replace(/^https?:\/\//i, "")
    .replace(/^@+/, "")
    .replace(/\/.*$/, "");
  const inboundAddress =
    inboundDomain && vault.inbound_email_token
      ? `vault-${vault.inbound_email_token}@${inboundDomain}`
      : null;
  const [pushPlanBooking, setPushPlanBooking] = useState<VaultBooking | null>(
    null,
  );
  const [pushFinanceBooking, setPushFinanceBooking] =
    useState<VaultBooking | null>(null);

  // Companion sharing state (Settings & Sharing tab)
  const [companionPinDraft, setCompanionPinDraft] = useState("");
  const [companionBusy, setCompanionBusy] = useState(false);
  const [companionError, setCompanionError] = useState("");
  const [companionMessage, setCompanionMessage] = useState("");
  const [companionCopied, setCompanionCopied] = useState(false);

  const online = useOnlineStatus();
  const vaultScopeKey = `owner:${vault.id}`;

  // Bulk select
  const [selectMode, setSelectMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [bulkDeleteError, setBulkDeleteError] = useState("");

  // Settings tab state
  const [titleDraft, setTitleDraft] = useState(initialVault.title);
  const [countryDraft, setCountryDraft] = useState(initialVault.country ?? "");
  const [startDateDraft, setStartDateDraft] = useState(
    initialVault.start_date ?? "",
  );
  const [endDateDraft, setEndDateDraft] = useState(initialVault.end_date ?? "");
  const [planIdDraft, setPlanIdDraft] = useState(initialVault.plan_id ?? "");
  const [financeIdDraft, setFinanceIdDraft] = useState(
    initialVault.finance_tracker_id ?? "",
  );
  const [chapterIdDraft, setChapterIdDraft] = useState(
    initialVault.chapter_id ?? "",
  );
  const [savingSettings, setSavingSettings] = useState(false);
  const [settingsMessage, setSettingsMessage] = useState("");
  const [settingsError, setSettingsError] = useState("");
  const [confirmDeleteVaultOpen, setConfirmDeleteVaultOpen] = useState(false);
  const [deletingVault, setDeletingVault] = useState(false);

  const sortedBookings = useMemo(
    () => sortBookingsChronologically(vault.bookings),
    [vault.bookings],
  );

  const drawerBooking = useMemo(
    () => sortedBookings.find((b) => b.id === drawerBookingId) ?? null,
    [drawerBookingId, sortedBookings],
  );

  // Happening Now / Up Next highlight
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
    const upNext = active.find((b) => {
      if (!b.start_at) return false;
      return new Date(b.start_at).getTime() > nowMs;
    });
    if (upNext) {
      return { booking: upNext, label: "UP NEXT" };
    }
    return null;
  }, [nowMs, sortedBookings]);

  // Free cancellation alerts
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

  function openAddBooking() {
    setEditingBooking(null);
    setBookingModalMounted(true);
    setBookingModalOpen(true);
  }

  function openEditBooking(booking: VaultBooking) {
    setDrawerBookingId(null);
    setEditingBooking(booking);
    setBookingModalMounted(true);
    setBookingModalOpen(true);
  }

  function openAiImport() {
    setAiModalMounted(true);
    setAiModalOpen(true);
  }

  function handleBookingSaved(saved: VaultBooking, isEdit: boolean) {
    setVault((current) => ({
      ...current,
      bookings: isEdit
        ? current.bookings.map((b) => (b.id === saved.id ? saved : b))
        : [...current.bookings, saved],
    }));
  }

  function handleBookingUpdated(updated: VaultBooking) {
    setVault((current) => ({
      ...current,
      bookings: current.bookings.map((b) => (b.id === updated.id ? updated : b)),
    }));
  }

  async function handleDeleteSingleBooking(booking: VaultBooking) {
    const response = await fetch(
      `/api/vault/${vault.id}/bookings/${booking.id}`,
      { method: "DELETE" },
    );
    if (response.ok) {
      setDrawerBookingId(null);
      setVault((current) => ({
        ...current,
        bookings: current.bookings.filter((b) => b.id !== booking.id),
      }));
      router.refresh();
    }
  }

  function exitSelectMode() {
    setSelectMode(false);
    setSelectedIds(new Set());
    setConfirmDeleteOpen(false);
    setBulkDeleteError("");
  }

  function toggleSelection(bookingId: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(bookingId)) next.delete(bookingId);
      else next.add(bookingId);
      return next;
    });
  }

  async function confirmBulkDeleteBookings() {
    if (bulkDeleting || selectedIds.size === 0) return;
    setBulkDeleting(true);
    setBulkDeleteError("");
    try {
      const response = await fetch(`/api/vault/${vault.id}/bookings/bulk-delete`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ bookingIds: [...selectedIds] }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        deletedIds?: string[];
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to delete selected bookings.");
      }
      const deletedSet = new Set(payload.deletedIds ?? [...selectedIds]);
      setVault((current) => ({
        ...current,
        bookings: current.bookings.filter((b) => !deletedSet.has(b.id)),
      }));
      exitSelectMode();
      router.refresh();
    } catch (err) {
      setBulkDeleteError(
        err instanceof Error ? err.message : "Unable to delete selected bookings.",
      );
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleSaveSettings(event: React.FormEvent) {
    event.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    setSettingsError("");
    setSettingsMessage("");
    try {
      const response = await fetch(`/api/vault/${vault.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: titleDraft.trim(),
          country: countryDraft || null,
          start_date: startDateDraft || null,
          end_date: endDateDraft || null,
          plan_id: planIdDraft || null,
          finance_tracker_id: financeIdDraft || null,
          chapter_id: chapterIdDraft || null,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        vault?: Partial<VaultDetail>;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to save Vault settings.");
      }
      setVault((current) => ({
        ...current,
        ...(payload.vault ?? {}),
      }));
      setSettingsMessage("Settings saved.");
      router.refresh();
    } catch (err) {
      setSettingsError(
        err instanceof Error ? err.message : "Unable to save Vault settings.",
      );
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleDeleteVault() {
    if (deletingVault) return;
    setDeletingVault(true);
    try {
      const response = await fetch(`/api/vault/${vault.id}`, {
        method: "DELETE",
      });
      if (response.ok) {
        router.push("/dashboard/vault");
        router.refresh();
      }
    } finally {
      setDeletingVault(false);
    }
  }

  async function handleCompanionAction(
    action: "enableWithPin" | "changePin" | "disable" | "resetLink",
  ) {
    if (companionBusy) return;
    setCompanionBusy(true);
    setCompanionError("");
    setCompanionMessage("");
    try {
      const response = await fetch(`/api/vault/${vault.id}/companion`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action,
          pin:
            action === "enableWithPin" || action === "changePin"
              ? companionPinDraft.trim()
              : undefined,
        }),
      });
      const payload = (await response.json().catch(() => ({}))) as {
        companion_enabled?: boolean;
        share_token?: string;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(payload.error ?? "Unable to update companion sharing.");
      }
      setVault((current) => ({
        ...current,
        companion_enabled: Boolean(payload.companion_enabled),
        share_token: payload.share_token ?? current.share_token,
      }));
      setCompanionPinDraft("");
      if (action === "enableWithPin") {
        setCompanionMessage("Companion link enabled with PIN.");
      } else if (action === "changePin") {
        setCompanionMessage("PIN updated. Previous companion sessions were signed out.");
      } else if (action === "resetLink") {
        setCompanionMessage("New companion link generated. Old links no longer work.");
      } else {
        setCompanionMessage("Companion sharing disabled.");
      }
    } catch (err) {
      setCompanionError(
        err instanceof Error ? err.message : "Unable to update companion sharing.",
      );
    } finally {
      setCompanionBusy(false);
    }
  }

  async function handleCopyInboundAddress() {
    if (!inboundAddress) {
      exitSelectMode();
      setActiveTab("settings");
      return;
    }
    try {
      await navigator.clipboard.writeText(inboundAddress);
      setInboundCopied(true);
      window.setTimeout(() => setInboundCopied(false), 2200);
    } catch {
      // Ignore clipboard failures
    }
  }

  async function handleInboundAction(
    payload: { action: "resetToken" } | { enabled: boolean },
  ) {
    if (inboundBusy) return;
    setInboundBusy(true);
    setInboundError("");
    setInboundMessage("");
    try {
      const response = await fetch(`/api/vault/${vault.id}/inbound`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = (await response.json().catch(() => ({}))) as {
        inbound_email_token?: string;
        inbound_email_enabled?: boolean;
        error?: string;
      };
      if (!response.ok) {
        setInboundError(
          data.error ?? "Unable to update email forwarding settings.",
        );
        return;
      }
      setVault((current) => ({
        ...current,
        inbound_email_token:
          data.inbound_email_token ?? current.inbound_email_token,
        inbound_email_enabled:
          data.inbound_email_enabled ?? current.inbound_email_enabled,
      }));
      setInboundMessage(
        "action" in payload
          ? "Forwarding address regenerated. The old address will no longer accept emails."
          : payload.enabled
            ? "Email forwarding enabled."
            : "Email forwarding paused.",
      );
      if ("action" in payload) {
        setConfirmRegenerateInbound(false);
      }
      router.refresh();
    } catch {
      setInboundError("Network error while updating forwarding settings.");
    } finally {
      setInboundBusy(false);
    }
  }

  async function handleCopyCompanionLink() {
    if (typeof window === "undefined") return;
    const url = `${window.location.origin}/vault/${vault.share_token}`;
    try {
      await navigator.clipboard.writeText(url);
      setCompanionCopied(true);
      window.setTimeout(() => setCompanionCopied(false), 2000);
    } catch {
      // Ignore clipboard failures
    }
  }

  const sharedCount = sortedBookings.filter(
    (b) => b.visibility === "shared",
  ).length;
  const personalCount = sortedBookings.length - sharedCount;

  return (
    <main
      className={`plan-shell vault-shell ${
        selectMode ? "plan-shell-has-savebar" : ""
      }`}
    >
      <UnifiedWorkspaceHeader
        activeModule="vault"
        title={vault.title}
        country={vault.country}
        startDate={vault.start_date}
        endDate={vault.end_date}
        category={linkedChapterCategory}
        links={{
          chapterId: vault.chapter_id,
          planId: vault.plan_id,
          vaultId: vault.id,
          trackerId: vault.finance_tracker_id,
        }}
        ownerDisplayName={displayName}
        profileDisplayName={displayName}
        profileUsername={username}
        profileAvatarUrl={avatarUrl}
        profileEmail={email}
        profileQuota={quota}
      />

      <section className="vault-workspace-hero vault-workspace-subbar">
        <div className="vault-hero-main">
          <div className="vault-subbar-meta">
            <span>
              {[
                `${sortedBookings.length} ${
                  sortedBookings.length === 1 ? "booking" : "bookings"
                }`,
                sharedCount > 0 ? `${sharedCount} shared` : "All personal",
              ].join(" · ")}
            </span>
          </div>

          <div className="vault-hero-actions">
            <div className="vault-forward-split" ref={inboundInfoRef}>
              <button
                type="button"
                className="vault-forward-main-btn"
                onClick={() => {
                  if (!inboundAddress || vault.inbound_email_enabled === false) {
                    exitSelectMode();
                    setActiveTab("settings");
                    return;
                  }
                  void handleCopyInboundAddress();
                }}
              >
                {inboundCopied ? "Copied address ✓" : "Forward email"}
              </button>
              <button
                type="button"
                className={`vault-forward-info-btn ${
                  inboundInfoOpen ? "is-open" : ""
                }`}
                aria-label="About Email Drop Box"
                aria-expanded={inboundInfoOpen}
                aria-controls="vault-inbound-info-popover"
                onClick={() => setInboundInfoOpen((open) => !open)}
              >
                <svg
                  viewBox="0 0 16 16"
                  width="14"
                  height="14"
                  aria-hidden="true"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.4"
                >
                  <circle cx="8" cy="8" r="6.25" />
                  <path d="M8 7.2v3.6M8 4.8h.01" strokeLinecap="round" />
                </svg>
              </button>
              {inboundInfoOpen && (
                <div
                  id="vault-inbound-info-popover"
                  className="vault-forward-popover"
                  role="dialog"
                  aria-label="Email Drop Box information"
                >
                  <p className="vault-forward-popover-title">Email Drop Box</p>
                  <p className="vault-forward-popover-body">
                    Forward airline, hotel, or tour confirmation emails to this
                    Vault&apos;s private address. hiplah saves the full email,
                    PDF tickets, and inline QR codes offline with zero inbox
                    access required.
                  </p>
                  <p className="vault-forward-popover-note">
                    Forwarded items appear as Personal drafts marked Needs
                    review until you edit them.
                  </p>
                </div>
              )}
            </div>
            <button
              type="button"
              className="plan-secondary-button"
              disabled={!online}
              title={!online ? "Reconnect to import bookings with AI" : undefined}
              onMouseEnter={() => void loadVaultAiImportModal()}
              onFocus={() => void loadVaultAiImportModal()}
              onClick={openAiImport}
            >
              Import AI
            </button>
            <button
              type="button"
              className="plan-primary-button"
              disabled={!online}
              title={!online ? "Reconnect to add bookings" : undefined}
              onMouseEnter={() => void loadVaultBookingModal()}
              onFocus={() => void loadVaultBookingModal()}
              onClick={openAddBooking}
            >
              + Add Booking
            </button>
          </div>
        </div>

        {!online && (
          <div className="offline-status-banner" role="status">
            <div className="offline-status-banner-copy">
              Offline mode · Open <Link href="/offline">Offline Packs</Link> for
              saved airplane-mode access
            </div>
          </div>
        )}

        <div className="vault-tab-bar" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "bookings"}
            className={activeTab === "bookings" ? "is-active" : ""}
            onClick={() => setActiveTab("bookings")}
          >
            Bookings ({sortedBookings.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "settings"}
            className={activeTab === "settings" ? "is-active" : ""}
            onClick={() => {
              exitSelectMode();
              setActiveTab("settings");
            }}
          >
            Settings & Sharing
          </button>
        </div>
      </section>

      {activeTab === "bookings" ? (
        <div className="vault-bookings-view">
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
                      onClick={() => setDrawerBookingId(booking.id)}
                    >
                      View
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {highlightInfo &&
            categoryFilter === "all" &&
            !searchQuery.trim() &&
            !selectMode && (
              <section
                className="vault-upnext-section"
                aria-label="Up next booking"
              >
                <span className="vault-section-kicker">
                  {highlightInfo.label}
                </span>
                <VaultBookingCard
                  booking={highlightInfo.booking}
                  highlightLabel={highlightInfo.label}
                  onOpenDetails={(b) => setDrawerBookingId(b.id)}
                  onOpenDriverCard={(b) => setDriverBooking(b)}
                  onOpenTicketViewer={(b) =>
                    setTicketViewerState({ booking: b })
                  }
                  onOpenEmail={(b) => setEmailViewerBooking(b)}
                  onReview={(b) => setReviewBooking(b)}
                />
              </section>
            )}

          <section className="vault-list-toolbar" aria-label="Filter bookings">
            <div className="vault-hub-count-group">
              <span className="vault-hub-count">
                {filteredBookings.length}{" "}
                {filteredBookings.length === 1 ? "booking" : "bookings"}
              </span>
              {filteredBookings.length > 0 && (
                <button
                  type="button"
                  className={`bulk-select-utility-btn ${
                    selectMode ? "is-active" : ""
                  }`}
                  onClick={() => {
                    if (selectMode) exitSelectMode();
                    else setSelectMode(true);
                  }}
                >
                  {selectMode ? "Done" : "Select"}
                </button>
              )}
            </div>

            <input
              type="search"
              className="vault-booking-search"
              placeholder="Search PNR, hotel, flight, address..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
          </section>

          <div className="vault-category-strip" role="tablist" aria-label="Filter by category">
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
                  ? "No bookings in this Vault yet"
                  : "No matching bookings"}
              </h2>
              <p>
                {sortedBookings.length === 0
                  ? "Add a booking manually with your original PDF/screenshot, or use Import AI to extract multiple confirmations in seconds."
                  : "Try clearing your search or selecting All categories."}
              </p>
              {sortedBookings.length === 0 ? (
                <div className="vault-empty-actions">
                  <button
                    type="button"
                    className="plan-primary-button"
                    onClick={openAddBooking}
                  >
                    + Add Booking
                  </button>
                  <button
                    type="button"
                    className="plan-secondary-button"
                    onClick={openAiImport}
                  >
                    Import AI
                  </button>
                </div>
              ) : (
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
                        selectMode={selectMode}
                        selected={selectedIds.has(booking.id)}
                        onToggleSelect={toggleSelection}
                        onOpenDetails={(b) => setDrawerBookingId(b.id)}
                        onOpenDriverCard={(b) => setDriverBooking(b)}
                        onOpenTicketViewer={(b) =>
                          setTicketViewerState({ booking: b })
                        }
                        onOpenEmail={(b) => setEmailViewerBooking(b)}
                        onReview={(b) => setReviewBooking(b)}
                      />
                    ))}
                  </div>
                </section>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="vault-settings-stack">
          <section className="vault-settings-panel">
            <p className="vault-section-kicker">
              EMAIL FORWARDING (DROP BOX)
            </p>
            <p className="vault-hint">
              Forward booking emails here to save the full email, QR codes, and
              PDF tickets privately to this Vault.
            </p>

            {inboundAddress ? (
              <div className="vault-companion-controls">
                <div className="vault-pnr-bar">
                  <div className="vault-pnr-copy-group">
                    <span className="vault-pnr-label">
                      {vault.inbound_email_enabled === false
                        ? "FORWARDING PAUSED"
                        : "VAULT DROP BOX ADDRESS"}
                    </span>
                    <code className="vault-inbound-url">{inboundAddress}</code>
                  </div>
                  <button
                    type="button"
                    className={`vault-pnr-copy-btn ${
                      inboundCopied ? "is-copied" : ""
                    }`}
                    onClick={() => void handleCopyInboundAddress()}
                  >
                    {inboundCopied ? "Copied ✓" : "Copy address"}
                  </button>
                </div>

                <div className="vault-companion-action-row">
                  <button
                    type="button"
                    className="plan-secondary-button"
                    disabled={inboundBusy}
                    onClick={() =>
                      void handleInboundAction({
                        enabled: vault.inbound_email_enabled === false,
                      })
                    }
                  >
                    {vault.inbound_email_enabled === false
                      ? "Enable forwarding"
                      : "Pause forwarding"}
                  </button>
                  {!confirmRegenerateInbound ? (
                    <button
                      type="button"
                      className="plan-secondary-button"
                      disabled={inboundBusy}
                      onClick={() => setConfirmRegenerateInbound(true)}
                    >
                      Regenerate address
                    </button>
                  ) : (
                    <div
                      className="unified-share-reset-confirm"
                      role="group"
                      aria-label="Confirm regenerate forwarding address"
                    >
                      <button
                        type="button"
                        className="unified-share-danger-btn is-confirm"
                        disabled={inboundBusy}
                        onClick={() =>
                          void handleInboundAction({ action: "resetToken" })
                        }
                      >
                        {inboundBusy ? "Regenerating..." : "Confirm regenerate"}
                      </button>
                      <button
                        type="button"
                        className="unified-share-pill-btn"
                        disabled={inboundBusy}
                        onClick={() => setConfirmRegenerateInbound(false)}
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
                {confirmRegenerateInbound && (
                  <p className="vault-privacy-banner">
                    Warning: your old forwarding address will stop working
                    immediately once regenerated.
                  </p>
                )}
              </div>
            ) : !inboundDomain ? (
              <p className="vault-privacy-banner">
                Set <code>NEXT_PUBLIC_VAULT_INBOUND_DOMAIN</code> in your
                environment and rebuild to enable forwarding addresses.
              </p>
            ) : (
              <p className="vault-privacy-banner">
                Forwarding address is not initialized for this Vault yet.
              </p>
            )}

            {inboundError && (
              <p className="plan-error" role="alert">
                {inboundError}
              </p>
            )}
            {inboundMessage && (
              <p className="vault-success-msg">{inboundMessage}</p>
            )}
          </section>

          <section className="vault-settings-panel">
            <p className="vault-section-kicker">COMPANION SHARING (READ ONLY)</p>
            <p className="vault-privacy-banner">
              {sharedCount} shared{" "}
              {sharedCount === 1 ? "booking" : "bookings"} visible to companions
              · {personalCount} personal{" "}
              {personalCount === 1 ? "booking stays" : "bookings stay"} private.
            </p>

            {vault.companion_enabled ? (
              <div className="vault-companion-controls">
                <div className="vault-pnr-bar">
                  <div className="vault-pnr-copy-group">
                    <span className="vault-pnr-label">COMPANION LINK</span>
                    <code className="vault-companion-url">
                      /vault/{vault.share_token}
                    </code>
                  </div>
                  <button
                    type="button"
                    className={`vault-pnr-copy-btn ${
                      companionCopied ? "is-copied" : ""
                    }`}
                    onClick={handleCopyCompanionLink}
                  >
                    {companionCopied ? "Copied ✓" : "Copy Link"}
                  </button>
                </div>

                <div className="vault-companion-pin-row">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    placeholder="New 4-8 digit PIN"
                    className="vault-filter-search"
                    value={companionPinDraft}
                    onChange={(e) =>
                      setCompanionPinDraft(
                        e.target.value.replace(/\D/g, "").slice(0, 8),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="plan-secondary-button"
                    disabled={companionBusy || companionPinDraft.length < 4}
                    onClick={() => handleCompanionAction("changePin")}
                  >
                    Change PIN
                  </button>
                </div>

                <div className="vault-companion-action-row">
                  <button
                    type="button"
                    className="plan-secondary-button"
                    disabled={companionBusy}
                    onClick={() => handleCompanionAction("resetLink")}
                  >
                    Reset Link
                  </button>
                  <button
                    type="button"
                    className="plan-secondary-button vault-danger-text"
                    disabled={companionBusy}
                    onClick={() => handleCompanionAction("disable")}
                  >
                    Disable Sharing
                  </button>
                </div>
              </div>
            ) : (
              <div className="vault-companion-controls">
                <p className="vault-hint">
                  Share only the bookings marked Shared (hotels, rental cars,
                  group tours) with trip companions using a 4-to-8-digit PIN.
                </p>
                <div className="vault-companion-pin-row">
                  <input
                    type="password"
                    inputMode="numeric"
                    maxLength={8}
                    placeholder="Set 4-8 digit PIN"
                    className="vault-filter-search"
                    value={companionPinDraft}
                    onChange={(e) =>
                      setCompanionPinDraft(
                        e.target.value.replace(/\D/g, "").slice(0, 8),
                      )
                    }
                  />
                  <button
                    type="button"
                    className="plan-primary-button"
                    disabled={companionBusy || companionPinDraft.length < 4}
                    onClick={() => handleCompanionAction("enableWithPin")}
                  >
                    {companionBusy ? "Enabling..." : "Enable with PIN"}
                  </button>
                </div>
              </div>
            )}

            {companionError && (
              <p className="plan-error" role="alert">
                {companionError}
              </p>
            )}
            {companionMessage && (
              <p className="vault-success-msg">{companionMessage}</p>
            )}
          </section>

          <section className="vault-settings-panel">
            <form className="vault-settings-form" onSubmit={handleSaveSettings}>
            <p className="vault-section-kicker">VAULT DETAILS</p>
            <label className="vault-field">
              <span>Vault title</span>
              <input
                type="text"
                required
                maxLength={120}
                value={titleDraft}
                onChange={(e) => setTitleDraft(e.target.value)}
              />
            </label>

            <div className="vault-field-grid">
              <div className="vault-field">
                <span>Country</span>
                <CountrySelect
                  value={countryDraft}
                  onChange={setCountryDraft}
                  initialFavoriteCountries={favoriteCountries}
                  label="Country"
                />
              </div>

              <div className="vault-field">
                <span>Dates</span>
                <DateRangeSelect
                  startDate={startDateDraft}
                  endDate={endDateDraft}
                  onChange={(nextStart, nextEnd) => {
                    setStartDateDraft(nextStart);
                    setEndDateDraft(nextEnd);
                  }}
                />
              </div>
            </div>

            <p className="vault-section-kicker">PRIVATE HIPLAH LINKS</p>
            <div className="vault-field-grid">
              <label className="vault-field">
                <span>Linked Plan</span>
                <select
                  className="vault-select"
                  value={planIdDraft}
                  onChange={(e) => setPlanIdDraft(e.target.value)}
                >
                  <option value="">None</option>
                  {availablePlans
                    .filter(
                      (p) => !p.linked_vault_id || p.linked_vault_id === vault.id,
                    )
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.title}
                      </option>
                    ))}
                </select>
              </label>

              <label className="vault-field">
                <span>Linked Expense Tracker</span>
                <select
                  className="vault-select"
                  value={financeIdDraft}
                  onChange={(e) => setFinanceIdDraft(e.target.value)}
                >
                  <option value="">None</option>
                  {availableFinances
                    .filter(
                      (f) => !f.linked_vault_id || f.linked_vault_id === vault.id,
                    )
                    .map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.title} ({f.base_currency})
                      </option>
                    ))}
                </select>
              </label>
            </div>

            <label className="vault-field">
              <span>Linked Photo Chapter (private hub cover only)</span>
              <select
                className="vault-select"
                value={chapterIdDraft}
                onChange={(e) => setChapterIdDraft(e.target.value)}
              >
                <option value="">None</option>
                {availableChapters
                  .filter(
                    (c) => !c.linked_vault_id || c.linked_vault_id === vault.id,
                  )
                  .map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
              </select>
            </label>

            {settingsError && (
              <p className="plan-error" role="alert">
                {settingsError}
              </p>
            )}
            {settingsMessage && (
              <p className="vault-success-msg">{settingsMessage}</p>
            )}

            <div className="vault-settings-actions">
              <button
                type="submit"
                className="plan-primary-button"
                disabled={savingSettings}
              >
                {savingSettings ? "Saving..." : "Save Settings"}
              </button>
              <button
                type="button"
                className="plan-secondary-button vault-danger-text"
                onClick={() => setConfirmDeleteVaultOpen(true)}
              >
                Delete Vault
              </button>
            </div>
          </form>
          </section>
        </div>
      )}

      {selectMode && (
        <BulkActionBar
          selectedCount={selectedIds.size}
          totalCount={filteredBookings.length}
          entityLabel="bookings"
          busy={bulkDeleting}
          onSelectAll={() =>
            setSelectedIds(new Set(filteredBookings.map((b) => b.id)))
          }
          onClear={() => setSelectedIds(new Set())}
          onCancel={exitSelectMode}
          onDelete={() => setConfirmDeleteOpen(true)}
        />
      )}

      <BulkDeleteConfirmModal
        isOpen={confirmDeleteOpen}
        title={`Delete ${selectedIds.size} ${
          selectedIds.size === 1 ? "booking" : "bookings"
        }?`}
        impactSummary="Selected bookings and their uploaded PDF/image attachments will be permanently removed."
        reassurance="Your linked Plan stops and Expense Tracker entries will stay untouched."
        deleting={bulkDeleting}
        error={bulkDeleteError}
        onCancel={() => setConfirmDeleteOpen(false)}
        onConfirm={confirmBulkDeleteBookings}
      />

      <BulkDeleteConfirmModal
        isOpen={confirmDeleteVaultOpen}
        title={`Delete "${vault.title}"?`}
        impactSummary="All bookings and uploaded PDF/image files in this Vault will be permanently deleted."
        reassurance="Your linked Plan, Expense Tracker, and Photo Chapter will stay untouched."
        deleting={deletingVault}
        onCancel={() => setConfirmDeleteVaultOpen(false)}
        onConfirm={handleDeleteVault}
      />

      {drawerBooking && (
        <VaultBookingDrawer
          vaultId={vault.id}
          booking={drawerBooking}
          linkedPlanId={vault.plan_id}
          linkedFinanceId={vault.finance_tracker_id}
          onClose={() => setDrawerBookingId(null)}
          onEdit={openEditBooking}
          onDelete={handleDeleteSingleBooking}
          onOpenDriverCard={(b) => setDriverBooking(b)}
          onOpenTicketViewer={(b, attachmentId) =>
            setTicketViewerState({ booking: b, attachmentId })
          }
          onOpenEmail={(b) => setEmailViewerBooking(b)}
          onReview={(b) => {
            setDrawerBookingId(null);
            setReviewBooking(b);
          }}
          onPushToPlan={(b) => {
            setDrawerBookingId(null);
            setPushPlanBooking(b);
          }}
          onPushToFinance={(b) => {
            setDrawerBookingId(null);
            setPushFinanceBooking(b);
          }}
          onBookingUpdated={handleBookingUpdated}
        />
      )}

      {pushPlanBooking && vault.linked_plan && (
        <PushToPlanModal
          vaultId={vault.id}
          planTitle={vault.linked_plan.title}
          planDays={linkedPlanDays}
          booking={pushPlanBooking}
          onClose={() => setPushPlanBooking(null)}
          onPushed={(stopId) => {
            setVault((current) => ({
              ...current,
              bookings: current.bookings.map((b) =>
                b.id === pushPlanBooking.id
                  ? { ...b, pushed_plan_stop_id: stopId }
                  : b,
              ),
            }));
            router.refresh();
          }}
        />
      )}

      {pushFinanceBooking && linkedFinanceContext && (
        <PushToFinanceModal
          vaultId={vault.id}
          tracker={linkedFinanceContext}
          planDays={linkedPlanDays}
          booking={pushFinanceBooking}
          onClose={() => setPushFinanceBooking(null)}
          onPushed={({ entryId, savedAmountMinor, savedCurrency }) => {
            setVault((current) => ({
              ...current,
              bookings: current.bookings.map((b) =>
                b.id === pushFinanceBooking.id
                  ? {
                      ...b,
                      pushed_finance_entry_id: entryId,
                      amount_minor: savedAmountMinor ?? b.amount_minor,
                      currency: savedCurrency ?? b.currency,
                    }
                  : b,
              ),
            }));
            router.refresh();
          }}
        />
      )}

      {bookingModalMounted && (
        <VaultBookingModal
          key={editingBooking?.id ?? "new-booking"}
          open={bookingModalOpen}
          vaultId={vault.id}
          editingBooking={editingBooking}
          onClose={() => setBookingModalOpen(false)}
          onSaved={handleBookingSaved}
        />
      )}

      {aiModalMounted && (
        <VaultAiImportModal
          open={aiModalOpen}
          vaultId={vault.id}
          vaultTitle={vault.title}
          country={vault.country}
          startDate={vault.start_date}
          endDate={vault.end_date}
          existingBookings={sortedBookings}
          onClose={() => setAiModalOpen(false)}
          onImported={({ updatedBookings, insertedBookings }) => {
            const updatedById = new Map(updatedBookings.map((b) => [b.id, b]));
            setVault((current) => ({
              ...current,
              bookings: [
                ...current.bookings.map((b) => updatedById.get(b.id) ?? b),
                ...insertedBookings,
              ],
            }));
            const msg =
              updatedBookings.length > 0 && insertedBookings.length > 0
                ? `Updated ${updatedBookings.length} + added ${insertedBookings.length} bookings`
                : updatedBookings.length > 0
                  ? updatedBookings.length === 1
                    ? "Booking updated"
                    : `Updated ${updatedBookings.length} bookings`
                  : insertedBookings.length === 1
                    ? "Booking imported"
                    : `Imported ${insertedBookings.length} bookings`;
            setToastMessage(msg);
            window.setTimeout(() => {
              setToastMessage((curr) => (curr === msg ? "" : curr));
            }, 3000);
            router.refresh();
          }}
        />
      )}

      {reviewBooking && (
        <VaultReviewModal
          key={reviewBooking.id}
          booking={reviewBooking}
          vaultId={vault.id}
          vaultTitle={vault.title}
          country={vault.country}
          startDate={vault.start_date}
          endDate={vault.end_date}
          existingBookings={sortedBookings}
          onClose={() => setReviewBooking(null)}
          onSaved={({ updatedBooking, insertedBookings, toast }) => {
            setVault((current) => ({
              ...current,
              bookings: [
                ...current.bookings.map((b) =>
                  b.id === updatedBooking.id ? updatedBooking : b,
                ),
                ...insertedBookings,
              ],
            }));
            setToastMessage(toast);
            window.setTimeout(() => {
              setToastMessage((curr) => (curr === toast ? "" : curr));
            }, 3000);
            router.refresh();
          }}
        />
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
          emailFetchUrl={`/api/vault/${vault.id}/bookings/${emailViewerBooking.id}/email`}
          onEmailLoaded={(bookingId, payload) => {
            setVault((current) => ({
              ...current,
              bookings: current.bookings.map((b) =>
                b.id === bookingId
                  ? {
                      ...b,
                      email_text_body: payload.email_text_body,
                      email_html_snapshot: payload.email_html_snapshot,
                    }
                  : b,
              ),
            }));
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
          onReviewBooking={online ? (b) => setReviewBooking(b) : undefined}
        />
      )}

      {toastMessage && (
        <div className="vault-toast" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}
    </main>
  );
}
