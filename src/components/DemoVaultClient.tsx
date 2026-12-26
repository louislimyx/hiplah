"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import UnifiedWorkspaceHeader from "@/components/UnifiedWorkspaceHeader";
import VaultBookingCard from "@/components/VaultBookingCard";
import { DEMO_ATTACHMENT_URLS, DEMO_VAULT_DETAIL } from "@/lib/demoSamples";
import { formatMinorAmount } from "@/lib/financeMath";
import {
  loadVaultDriverCardModal,
  loadVaultEmailViewerModal,
  loadVaultTicketViewerModal,
} from "@/lib/lazy-modals";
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
} from "@/lib/vault-types";

const VaultDriverCardModal = dynamic(loadVaultDriverCardModal, { ssr: false });
const VaultEmailViewerModal = dynamic(loadVaultEmailViewerModal, {
  ssr: false,
});
const VaultTicketViewerModal = dynamic(loadVaultTicketViewerModal, {
  ssr: false,
});

function formatDetailKey(key: string): string {
  return key
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export default function DemoVaultClient() {
  const [categoryFilter, setCategoryFilter] = useState<
    "all" | VaultBookingCategory
  >("all");
  const [visibilityFilter, setVisibilityFilter] = useState<
    "all" | "shared" | "personal"
  >("all");
  const [search, setSearch] = useState("");
  const [drawerBooking, setDrawerBooking] = useState<VaultBooking | null>(null);
  const [driverBooking, setDriverBooking] = useState<VaultBooking | null>(null);
  const [emailViewerBooking, setEmailViewerBooking] =
    useState<VaultBooking | null>(null);
  const [ticketViewerState, setTicketViewerState] = useState<{
    booking: VaultBooking;
    attachmentId?: string;
  } | null>(null);
  const [drawerCopied, setDrawerCopied] = useState(false);
  // Anchor demo countdown 7 days before the 12 Nov trip (4 days before the 9 Nov free-cancel cutoff)
  const nowMs = Date.parse("2026-11-05T09:00:00+08:00");

  const allBookings = DEMO_VAULT_DETAIL.bookings;

  const freeCancelAlerts = useMemo(() => {
    return allBookings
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
  }, [allBookings, nowMs]);

  const filteredBookings = useMemo(() => {
    const q = search.trim().toLocaleLowerCase();
    return allBookings.filter((b) => {
      if (categoryFilter !== "all" && b.category !== categoryFilter) {
        return false;
      }
      if (visibilityFilter !== "all" && b.visibility !== visibilityFilter) {
        return false;
      }
      if (q) {
        const hay = [
          b.title,
          b.provider ?? "",
          b.confirmation_code ?? "",
          b.location_name ?? "",
          b.address ?? "",
          b.local_address ?? "",
        ]
          .join(" ")
          .toLocaleLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [allBookings, categoryFilter, search, visibilityFilter]);

  const groupedByDay = useMemo(() => {
    const groups: { key: string; label: string; items: VaultBooking[] }[] = [];
    const byKey = new Map<string, VaultBooking[]>();
    for (const booking of filteredBookings) {
      const key = formatVaultDayKey(booking.start_at, booking.timezone);
      const list = byKey.get(key) ?? [];
      list.push(booking);
      byKey.set(key, list);
    }
    for (const [key, items] of byKey.entries()) {
      const label = formatVaultDayHeading(key);
      groups.push({ key, label, items });
    }
    return groups;
  }, [filteredBookings]);

  async function handleCopyDrawerCode(code: string) {
    try {
      await navigator.clipboard.writeText(code);
      setDrawerCopied(true);
      window.setTimeout(() => setDrawerCopied(false), 2000);
    } catch {
      // ignore
    }
  }

  const sharedCount = useMemo(
    () => allBookings.filter((b) => b.visibility === "shared").length,
    [allBookings],
  );

  return (
    <main className="plan-shell vault-workspace-shell">
      <UnifiedWorkspaceHeader
        mode="sample"
        activeModule="vault"
        title={DEMO_VAULT_DETAIL.title}
        country={DEMO_VAULT_DETAIL.country}
        startDate={DEMO_VAULT_DETAIL.start_date}
        endDate={DEMO_VAULT_DETAIL.end_date}
        category="Trip"
      />

      <section className="vault-workspace-hero vault-workspace-subbar">
        <div className="vault-hero-main">
          <div className="vault-subbar-meta">
            <span>
              {[
                `${allBookings.length} ${
                  allBookings.length === 1 ? "booking" : "bookings"
                }`,
                `${sharedCount} shared`,
                `${allBookings.length - sharedCount} personal`,
              ].join(" · ")}
            </span>
          </div>

          <div
            className="demo-vault-vis-pills"
            role="group"
            aria-label="Filter visibility"
          >
            {(
              [
                ["all", `Owner View (${allBookings.length})`],
                ["shared", `Companion View (${sharedCount})`],
                ["personal", `Personal (${allBookings.length - sharedCount})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`vault-filter-pill ${
                  visibilityFilter === key ? "is-active" : ""
                }`}
                onClick={() => setVisibilityFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </section>

        {freeCancelAlerts.length > 0 && (
          <section
            className="vault-cancel-strip"
            aria-label="Free cancellation cutoffs"
          >
            <span className="vault-section-kicker">FREE CANCELLATION ALERTS</span>
            <div className="vault-cancel-strip-items">
              {freeCancelAlerts.map(({ booking, info }) => (
                <button
                  key={booking.id}
                  type="button"
                  className="vault-cancel-chip"
                  onClick={() => setDrawerBooking(booking)}
                >
                  <strong>{booking.title}</strong>
                  <span> · {info.label}</span>
                </button>
              ))}
            </div>
          </section>
        )}

        <section className="vault-highlight-section" aria-label="Up Next booking">
          <span className="vault-section-kicker">UP NEXT</span>
          <VaultBookingCard
            booking={allBookings[0]}
            highlightLabel="UP NEXT"
            nowMs={nowMs}
            onOpenDetails={setDrawerBooking}
            onOpenTicketViewer={(b) => setTicketViewerState({ booking: b })}
            onOpenDriverCard={setDriverBooking}
            onOpenEmail={setEmailViewerBooking}
          />
        </section>

        <section className="vault-toolbar">
          <div className="vault-toolbar-top">
            <span className="vault-count-label">
              {filteredBookings.length}{" "}
              {filteredBookings.length === 1 ? "booking" : "bookings"}
            </span>
            <div className="vault-search-wrap">
              <input
                type="search"
                className="vault-search-input"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search PNR, hotel, flight..."
                aria-label="Search sample bookings"
              />
              {search && (
                <button
                  type="button"
                  className="vault-search-clear"
                  aria-label="Clear search"
                  onClick={() => setSearch("")}
                >
                  ×
                </button>
              )}
            </div>
          </div>

          <div className="vault-category-pills" role="tablist" aria-label="Category filter">
            <button
              type="button"
              className={`vault-filter-pill ${
                categoryFilter === "all" ? "is-active" : ""
              }`}
              onClick={() => setCategoryFilter("all")}
            >
              All
            </button>
            {VAULT_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                className={`vault-filter-pill ${
                  categoryFilter === cat ? "is-active" : ""
                }`}
                onClick={() => setCategoryFilter(cat)}
              >
                {VAULT_CATEGORY_LABELS[cat]}
              </button>
            ))}
          </div>
        </section>

        <div className="vault-timeline">
          {groupedByDay.map((group) => (
            <section key={group.key} className="vault-day-group">
              <h2 className="vault-day-heading">{group.label}</h2>
              <div className="vault-day-cards">
                {group.items.map((booking) => (
                  <VaultBookingCard
                    key={booking.id}
                    booking={booking}
                    nowMs={nowMs}
                    onOpenDetails={setDrawerBooking}
                    onOpenTicketViewer={(b) =>
                      setTicketViewerState({ booking: b })
                    }
                    onOpenDriverCard={setDriverBooking}
                    onOpenEmail={setEmailViewerBooking}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>

        {drawerBooking && (() => {
          const drawerStartLabel = formatVaultDateTime(
            drawerBooking.start_at,
            drawerBooking.timezone,
            { allDay: drawerBooking.all_day, includeYear: true },
          );
          const drawerEndLabel = drawerBooking.end_at
            ? formatVaultDateTime(
                drawerBooking.end_at,
                drawerBooking.end_timezone ?? drawerBooking.timezone,
                { allDay: drawerBooking.all_day, includeYear: true },
              )
            : "";
          const drawerFreeCancel =
            drawerBooking.status !== "cancelled"
              ? formatFreeCancelCountdown(
                  drawerBooking.free_cancel_until,
                  drawerBooking.timezone,
                  nowMs,
                )
              : null;
          const drawerMapLink = buildVaultMapLink(drawerBooking);
          const drawerDetailEntries = Object.entries(
            drawerBooking.details_json ?? {},
          ).filter(([, v]) => typeof v === "string" && v.trim().length > 0);
          const drawerCostLabel =
            drawerBooking.amount_minor !== null && drawerBooking.currency
              ? formatMinorAmount(
                  drawerBooking.amount_minor,
                  drawerBooking.currency,
                )
              : null;

          return (
            <div
              className="vault-drawer-backdrop"
              role="presentation"
              onMouseDown={(event) => {
                if (event.target === event.currentTarget) {
                  setDrawerBooking(null);
                }
              }}
            >
              <aside
                className="vault-drawer"
                role="dialog"
                aria-modal="true"
                aria-labelledby="demo-vault-drawer-title"
              >
                <header className="vault-drawer-header">
                  <div>
                    <p className="plan-kicker">
                      {VAULT_CATEGORY_LABELS[drawerBooking.category].toUpperCase()}{" "}
                      · {VAULT_STATUS_LABELS[drawerBooking.status].toUpperCase()}
                    </p>
                    <h2 id="demo-vault-drawer-title">{drawerBooking.title}</h2>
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
                        onClick={() =>
                          void handleCopyDrawerCode(
                            drawerBooking.confirmation_code!,
                          )
                        }
                      >
                        {drawerCopied ? "Copied ✓" : "Copy"}
                      </button>
                    </div>
                  )}

                  <div className="vault-drawer-section">
                    <span className="vault-section-kicker">PRIVACY</span>
                    <p className="vault-drawer-line">
                      <strong>Visibility:</strong>{" "}
                      {drawerBooking.visibility === "shared"
                        ? "Shared (Companions)"
                        : "Personal (Only me)"}
                    </p>
                  </div>

                  <div className="vault-drawer-section">
                    <span className="vault-section-kicker">
                      SCHEDULE &amp; LOCATION
                    </span>
                    {drawerStartLabel && (
                      <p className="vault-drawer-line">
                        <strong>Start:</strong> {drawerStartLabel}
                      </p>
                    )}
                    {drawerEndLabel && (
                      <p className="vault-drawer-line">
                        <strong>End:</strong> {drawerEndLabel}
                      </p>
                    )}
                    {drawerFreeCancel && !drawerFreeCancel.expired && (
                      <p
                        className={`vault-free-cancel-pill ${
                          drawerFreeCancel.urgent ? "is-urgent" : ""
                        }`}
                      >
                        {drawerFreeCancel.label}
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
                        <strong>Driver card:</strong>{" "}
                        {drawerBooking.local_address}
                      </p>
                    )}
                    {drawerCostLabel && (
                      <p className="vault-drawer-line">
                        <strong>Total cost:</strong> {drawerCostLabel}
                      </p>
                    )}

                    {(drawerBooking.local_address ||
                      drawerBooking.address ||
                      drawerMapLink) && (
                      <div className="vault-drawer-quick-links">
                        {(drawerBooking.local_address ||
                          drawerBooking.address) && (
                          <button
                            type="button"
                            className="plan-secondary-button"
                            onClick={() => setDriverBooking(drawerBooking)}
                          >
                            Show to Driver
                          </button>
                        )}
                        {drawerMapLink && (
                          <a
                            href={drawerMapLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="plan-secondary-button"
                          >
                            Open Map ↗
                          </a>
                        )}
                      </div>
                    )}
                  </div>

                  {drawerDetailEntries.length > 0 && (
                    <div className="vault-drawer-section">
                      <span className="vault-section-kicker">
                        BOOKING DETAILS
                      </span>
                      <dl className="vault-details-dl">
                        {drawerDetailEntries.map(([key, value]) => (
                          <div key={key} className="vault-details-row">
                            <dt>{formatDetailKey(key)}</dt>
                            <dd>{String(value)}</dd>
                          </div>
                        ))}
                      </dl>
                    </div>
                  )}

                  {drawerBooking.notes && (
                    <div className="vault-drawer-section">
                      <span className="vault-section-kicker">NOTES</span>
                      <p className="vault-drawer-notes">
                        {drawerBooking.notes}
                      </p>
                    </div>
                  )}

                  {drawerBooking.attachments.length > 0 && (
                    <div className="vault-drawer-section">
                      <span className="vault-section-kicker">
                        TICKETS &amp; VOUCHERS
                      </span>
                      <ul className="vault-attachment-list">
                        {drawerBooking.attachments.map((att) => (
                          <li key={att.id} className="vault-attachment-row">
                            <div className="vault-attachment-info">
                              <strong>{att.original_filename}</strong>
                              <span>Sample vector ticket</span>
                            </div>
                            <div className="vault-attachment-actions">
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
                                View Ticket
                              </button>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </aside>
            </div>
          );
        })()}

        <VaultDriverCardModal
          booking={driverBooking}
          onClose={() => setDriverBooking(null)}
        />

        <VaultTicketViewerModal
          booking={ticketViewerState?.booking ?? null}
          initialAttachmentId={ticketViewerState?.attachmentId ?? null}
          resolveAttachmentUrl={(att) => DEMO_ATTACHMENT_URLS[att.id] ?? null}
          onClose={() => setTicketViewerState(null)}
        />

        {emailViewerBooking && bookingHasEmail(emailViewerBooking) && (
          <VaultEmailViewerModal
            booking={emailViewerBooking}
            onClose={() => setEmailViewerBooking(null)}
          />
        )}
    </main>
  );
}
