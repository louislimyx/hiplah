"use client";

import dynamic from "next/dynamic";
import { useMemo, useState } from "react";
import DemoPreviewBar from "@/components/DemoPreviewBar";
import VaultBookingCard from "@/components/VaultBookingCard";
import { DEMO_ATTACHMENT_URLS, DEMO_VAULT_DETAIL } from "@/lib/demoSamples";
import { formatMinorAmount } from "@/lib/financeMath";
import {
  loadVaultDriverCardModal,
  loadVaultTicketViewerModal,
} from "@/lib/lazy-modals";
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
} from "@/lib/vault-types";

const VaultDriverCardModal = dynamic(loadVaultDriverCardModal, { ssr: false });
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
  const [ticketViewerState, setTicketViewerState] = useState<{
    booking: VaultBooking;
    attachmentId?: string;
  } | null>(null);
  const [drawerCopied, setDrawerCopied] = useState(false);
  const [nowMs] = useState(() => Date.now());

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

  return (
    <div className="demo-suite-page">
      <DemoPreviewBar active="vault" />
      <main className="plan-shell demo-suite-shell">
        <header className="demo-pillar-head">
          <div>
            <p className="plan-kicker">HIPLAH VAULT · PRIVATE BOOKINGS</p>
            <h1>{DEMO_VAULT_DETAIL.title}</h1>
            <p className="demo-pillar-meta">
              Tap Copy PNR, Show Ticket, or Show to Driver (large-text taxi card).
              Toggle Personal vs Shared to see how companion sharing stays isolated.
            </p>
          </div>
          <div className="demo-vault-vis-pills" role="group" aria-label="Filter visibility">
            {(
              [
                ["all", "Owner View (All 5)"],
                ["shared", "Companion View (Shared only · 3)"],
                ["personal", "Personal Only (2)"],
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
        </header>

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
                  <span>{info.label}</span>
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
            onOpenDetails={setDrawerBooking}
            onOpenTicketViewer={(b) => setTicketViewerState({ booking: b })}
            onOpenDriverCard={setDriverBooking}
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
                    onOpenDetails={setDrawerBooking}
                    onOpenTicketViewer={(b) =>
                      setTicketViewerState({ booking: b })
                    }
                    onOpenDriverCard={setDriverBooking}
                  />
                ))}
              </div>
            </section>
          ))}
        </div>

        {drawerBooking && (
          <div
            className="vault-drawer-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="demo-vault-drawer-title"
            onClick={(event) => {
              if (event.target === event.currentTarget) setDrawerBooking(null);
            }}
          >
            <aside className="vault-drawer">
              <div className="vault-drawer-head">
                <div>
                  <span className="vault-badge vault-badge-category">
                    {VAULT_CATEGORY_LABELS[drawerBooking.category]}
                  </span>
                  <h2 id="demo-vault-drawer-title">{drawerBooking.title}</h2>
                  {drawerBooking.provider && (
                    <p className="vault-drawer-provider">
                      {drawerBooking.provider}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="vault-icon-close"
                  aria-label="Close details"
                  onClick={() => setDrawerBooking(null)}
                >
                  ×
                </button>
              </div>

              <div className="vault-drawer-body">
                {drawerBooking.confirmation_code && (
                  <div className="vault-drawer-pnr-box">
                    <span>CONFIRMATION / PNR</span>
                    <div>
                      <code>{drawerBooking.confirmation_code}</code>
                      <button
                        type="button"
                        className="plan-secondary-button"
                        onClick={() =>
                          void handleCopyDrawerCode(
                            drawerBooking.confirmation_code!,
                          )
                        }
                      >
                        {drawerCopied ? "Copied ✓" : "Copy"}
                      </button>
                    </div>
                  </div>
                )}

                <dl className="vault-drawer-meta">
                  <div>
                    <dt>Status</dt>
                    <dd>{VAULT_STATUS_LABELS[drawerBooking.status]}</dd>
                  </div>
                  <div>
                    <dt>Visibility</dt>
                    <dd>
                      {drawerBooking.visibility === "shared"
                        ? "Shared with companions"
                        : "Personal (owner only)"}
                    </dd>
                  </div>
                  {drawerBooking.start_at && (
                    <div>
                      <dt>Starts</dt>
                      <dd>
                        {formatVaultDateTime(
                          drawerBooking.start_at,
                          drawerBooking.timezone,
                        )}
                      </dd>
                    </div>
                  )}
                  {drawerBooking.end_at && (
                    <div>
                      <dt>Ends</dt>
                      <dd>
                        {formatVaultDateTime(
                          drawerBooking.end_at,
                          drawerBooking.end_timezone || drawerBooking.timezone,
                        )}
                      </dd>
                    </div>
                  )}
                  {drawerBooking.amount_minor !== null &&
                    drawerBooking.currency && (
                      <div>
                        <dt>Total cost</dt>
                        <dd>
                          {formatMinorAmount(
                            drawerBooking.amount_minor,
                            drawerBooking.currency,
                          )}
                        </dd>
                      </div>
                    )}
                  {(drawerBooking.location_name || drawerBooking.address) && (
                    <div>
                      <dt>Location</dt>
                      <dd>
                        {[drawerBooking.location_name, drawerBooking.address]
                          .filter(Boolean)
                          .join(" · ")}
                        {buildVaultMapLink(drawerBooking) && (
                          <>
                            {" "}
                            <a
                              href={buildVaultMapLink(drawerBooking)!}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="vault-inline-link"
                            >
                              Open Map ↗
                            </a>
                          </>
                        )}
                      </dd>
                    </div>
                  )}
                </dl>

                {drawerBooking.local_address && (
                  <div className="vault-drawer-section">
                    <h3>Local-language address</h3>
                    <p className="vault-local-address-preview">
                      {drawerBooking.local_address}
                    </p>
                    <button
                      type="button"
                      className="plan-secondary-button"
                      onClick={() => setDriverBooking(drawerBooking)}
                    >
                      Show to Driver
                    </button>
                  </div>
                )}

                {Object.keys(drawerBooking.details_json ?? {}).length > 0 && (
                  <div className="vault-drawer-section">
                    <h3>Additional details</h3>
                    <dl className="vault-drawer-meta">
                      {Object.entries(drawerBooking.details_json).map(
                        ([key, value]) => (
                          <div key={key}>
                            <dt>{formatDetailKey(key)}</dt>
                            <dd>{String(value)}</dd>
                          </div>
                        ),
                      )}
                    </dl>
                  </div>
                )}

                {drawerBooking.notes && (
                  <div className="vault-drawer-section">
                    <h3>Notes</h3>
                    <p className="vault-drawer-notes">{drawerBooking.notes}</p>
                  </div>
                )}

                {drawerBooking.attachments.length > 0 && (
                  <div className="vault-drawer-section">
                    <h3>Sample ticket attachments</h3>
                    <ul className="vault-attachment-list">
                      {drawerBooking.attachments.map((att) => (
                        <li key={att.id} className="vault-attachment-item">
                          <div>
                            <strong>{att.original_filename}</strong>
                            <span>Sample vector ticket</span>
                          </div>
                          <button
                            type="button"
                            className="plan-secondary-button"
                            onClick={() =>
                              setTicketViewerState({
                                booking: drawerBooking,
                                attachmentId: att.id,
                              })
                            }
                          >
                            View Ticket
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
      </main>
    </div>
  );
}
