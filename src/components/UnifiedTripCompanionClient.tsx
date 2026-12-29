"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState, type FormEvent } from "react";
import BrandMark from "@/components/BrandMark";
import QuickCurrencyConverter from "@/components/QuickCurrencyConverter";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import { formatCountriesDisplay, getChapterCountries } from "@/lib/countries";
import { formatDateRange } from "@/lib/dates";
import { formatMinorAmount } from "@/lib/financeMath";
import { loadVaultEmailViewerModal } from "@/lib/lazy-modals";
import {
  bookingHasEmail,
  VAULT_CATEGORY_LABELS,
  type VaultBooking,
} from "@/lib/vault-types";
import type { UnifiedCompanionTripData } from "@/lib/unifiedCompanionAuth";

const VaultEmailViewerModal = dynamic(loadVaultEmailViewerModal, {
  ssr: false,
});

type CompanionTab = "plan" | "vault" | "finance";

type InitialState =
  | { status: "inactive" }
  | { status: "locked"; title: string }
  | { status: "unlocked"; trip: UnifiedCompanionTripData; pinProtected: boolean };

function availableTabsFor(trip: UnifiedCompanionTripData): CompanionTab[] {
  const tabs: CompanionTab[] = [];
  if (trip.share_plan && trip.plan) tabs.push("plan");
  if (trip.share_vault && trip.vault) tabs.push("vault");
  if (trip.share_finance && trip.finance) tabs.push("finance");
  return tabs;
}

export default function UnifiedTripCompanionClient({
  token,
  initialState,
}: {
  token: string;
  initialState: InitialState;
}) {
  const [state, setState] = useState<InitialState>(initialState);
  const [pin, setPin] = useState("");
  const [unlocking, setUnlocking] = useState(false);
  const [pinError, setPinError] = useState("");
  const [fxOpen, setFxOpen] = useState(false);
  const [emailViewerBooking, setEmailViewerBooking] =
    useState<VaultBooking | null>(null);

  const initialTabs =
    initialState.status === "unlocked"
      ? availableTabsFor(initialState.trip)
      : [];
  const [activeTab, setActiveTab] = useState<CompanionTab>(
    initialTabs[0] ?? "plan",
  );

  async function handleUnlock(event: FormEvent) {
    event.preventDefault();
    if (unlocking || !pin.trim()) return;
    setUnlocking(true);
    setPinError("");
    try {
      const res = await fetch(`/api/trip-share/${token}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pin: pin.trim() }),
      });
      const payload = (await res.json().catch(() => ({}))) as {
        error?: string;
        trip?: UnifiedCompanionTripData;
      };
      if (!res.ok || !payload.trip) {
        throw new Error(payload.error ?? "Incorrect PIN.");
      }
      const tabs = availableTabsFor(payload.trip);
      setActiveTab(tabs[0] ?? "plan");
      setState({ status: "unlocked", trip: payload.trip, pinProtected: true });
      setPin("");
    } catch (err) {
      setPinError(err instanceof Error ? err.message : "Unable to unlock.");
    } finally {
      setUnlocking(false);
    }
  }

  async function handleLock() {
    await fetch(`/api/trip-share/${token}/logout`, { method: "POST" }).catch(
      () => null,
    );
    if (state.status === "unlocked") {
      setState({ status: "locked", title: state.trip.title });
    }
  }

  if (state.status === "inactive") {
    return (
      <main className="plan-shell companion-trip-shell">
        <header className="plan-dashboard-header">
          <Link href="/" className="site-brand-link">
            <BrandMark />
          </Link>
        </header>
        <section className="companion-trip-empty-card">
          <p className="plan-kicker">SHARED TRIP</p>
          <h1>This companion link is inactive</h1>
          <p>
            The trip owner has turned off or reset this link. Ask them for a
            fresh link if you need access.
          </p>
        </section>
      </main>
    );
  }

  if (state.status === "locked") {
    return (
      <main className="plan-shell companion-trip-shell">
        <header className="plan-dashboard-header">
          <Link href="/" className="site-brand-link">
            <BrandMark />
          </Link>
        </header>
        <section className="companion-trip-pin-card">
          <p className="plan-kicker">COMPANION TRIP LINK</p>
          <h1>{state.title}</h1>
          <p>Enter the trip PIN shared by the organizer to view this trip.</p>
          <form className="companion-trip-pin-form" onSubmit={handleUnlock}>
            <input
              type="password"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={8}
              value={pin}
              onChange={(event) => {
                setPin(event.target.value.replace(/\D/g, ""));
                setPinError("");
              }}
              placeholder="Enter 4-8 digit PIN"
              autoFocus
            />
            <button
              type="submit"
              className="plan-primary-button"
              disabled={unlocking || pin.length < 4}
            >
              {unlocking ? "Unlocking..." : "Unlock Trip"}
            </button>
          </form>
          {pinError && (
            <p className="plan-error" role="alert">
              {pinError}
            </p>
          )}
        </section>
      </main>
    );
  }

  const { trip, pinProtected } = state;
  const tabs = availableTabsFor(trip);
  const currentTab: CompanionTab = tabs.includes(activeTab)
    ? activeTab
    : tabs[0] ?? "plan";
  const dateRange =
    trip.start_date || trip.end_date
      ? formatDateRange(trip.start_date, trip.end_date, "")
      : "";
  const formattedCountries =
    formatCountriesDisplay(getChapterCountries(trip), {
      maxVisible: 3,
      separator: " · ",
    }) || null;
  const metaLine = [formattedCountries, dateRange].filter(Boolean).join(" · ");

  return (
    <main className="plan-shell companion-trip-shell">
      <header className="plan-dashboard-header">
        <Link href="/" className="site-brand-link">
          <BrandMark />
        </Link>
        <div className="companion-trip-header-right">
          {trip.journal && (
            <Link
              href={`/c/${trip.journal.share_token}`}
              className="unified-ws-share-btn"
            >
              Chapter ↗
            </Link>
          )}
          {pinProtected && (
            <button
              type="button"
              className="unified-ws-share-btn"
              onClick={() => void handleLock()}
            >
              Lock
            </button>
          )}
        </div>
      </header>

      <section className="unified-ws-header" aria-label="Shared trip header">
        <div className="unified-ws-top-row">
          <div className="unified-ws-identity-col">
            <p className="plan-kicker">COMPANION TRIP</p>
            <h1 className="unified-ws-title">{trip.title}</h1>
            {metaLine && <p className="unified-ws-meta">{metaLine}</p>}
          </div>
        </div>

        {tabs.length > 0 && (
          <nav className="unified-ws-tabbar" aria-label="Shared trip modules">
            <div className="unified-ws-tabs" role="tablist">
              {tabs.map((tab) => {
                const label =
                  tab === "plan"
                    ? "Plan"
                    : tab === "vault"
                      ? "Vault"
                      : "Finance";
                const isActive = currentTab === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`unified-ws-tab ${isActive ? "is-active" : ""}`}
                    onClick={() => setActiveTab(tab)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </nav>
        )}
      </section>

      {tabs.length === 0 && (
        <section className="companion-trip-empty-card">
          <p className="plan-kicker">NO MODULES ENABLED</p>
          <h2>Nothing is shared on this link yet</h2>
          <p>
            The trip owner has disabled Plan, Vault, and Finance sharing for
            this link.
          </p>
        </section>
      )}

      {currentTab === "plan" && trip.plan && (
        <TripPlanOptionCView
          plan={trip.plan.plan}
          days={trip.plan.days}
          stops={trip.plan.stops}
          hero={false}
        />
      )}

      {currentTab === "vault" && trip.vault && (
        <section className="companion-trip-section" aria-label="Shared bookings">
          <div className="companion-trip-section-head">
            <p className="plan-kicker">SHARED BOOKINGS</p>
            <span>
              {trip.vault.bookings.length}{" "}
              {trip.vault.bookings.length === 1 ? "booking" : "bookings"}
            </span>
          </div>
          {trip.vault.bookings.length === 0 ? (
            <div className="companion-trip-empty-card">
              <p>No shared bookings in this Vault yet.</p>
            </div>
          ) : (
            <div className="companion-vault-grid">
              {trip.vault.bookings.map((booking) => (
                <article key={booking.id} className="companion-vault-card">
                  <div className="companion-vault-card-head">
                    <span className="vault-badge vault-badge-category">
                      {VAULT_CATEGORY_LABELS[booking.category] ??
                        booking.category}
                    </span>
                    {booking.confirmation_code && (
                      <code className="companion-vault-code">
                        {booking.confirmation_code}
                      </code>
                    )}
                  </div>
                  <h3>{booking.title}</h3>
                  {booking.provider && (
                    <p className="companion-vault-meta">{booking.provider}</p>
                  )}
                  {(booking.location_name || booking.address) && (
                    <p className="companion-vault-meta">
                      {[booking.location_name, booking.address]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  )}
                  {booking.notes && (
                    <p className="companion-vault-notes">{booking.notes}</p>
                  )}
                  {booking.map_url && (
                    <a
                      href={booking.map_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="companion-vault-map-link"
                    >
                      Open Map ↗
                    </a>
                  )}
                  {bookingHasEmail(booking) && (
                    <button
                      type="button"
                      className="plan-secondary-button"
                      onClick={() => setEmailViewerBooking(booking)}
                    >
                      View original email
                    </button>
                  )}
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {currentTab === "finance" && trip.finance && (
        <section className="companion-trip-section" aria-label="Shared expenses">
          <div className="companion-trip-section-head">
            <div>
              <p className="plan-kicker">SHARED EXPENSES</p>
              <strong>
                Total{" "}
                {formatMinorAmount(
                  trip.finance.total_spent_minor,
                  trip.finance.tracker.base_currency,
                )}
              </strong>
            </div>
            <button
              type="button"
              className={`unified-ws-share-btn ${fxOpen ? "is-active" : ""}`}
              onClick={() => setFxOpen((v) => !v)}
            >
              {fxOpen ? "Hide FX" : "FX"}
            </button>
          </div>

          {fxOpen && (
            <div style={{ marginBottom: 18 }}>
              <QuickCurrencyConverter
                baseCurrency={trip.finance.tracker.base_currency}
                customRates={trip.finance.tracker.fx_rates}
                compact
              />
            </div>
          )}

          {trip.finance.settlements.length > 0 && (
            <div className="companion-finance-card">
              <p className="plan-kicker">WHO OWES WHOM</p>
              <ul className="companion-finance-list">
                {trip.finance.settlements.map((s) => (
                  <li key={`${s.fromMemberId}-${s.toMemberId}`}>
                    <span>
                      <strong>{s.fromName}</strong> pays{" "}
                      <strong>{s.toName}</strong>
                    </span>
                    <strong>
                      {formatMinorAmount(
                        s.amountMinor,
                        trip.finance!.tracker.base_currency,
                      )}
                    </strong>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="companion-finance-card">
            <p className="plan-kicker">
              EXPENSES ({trip.finance.entries.length})
            </p>
            {trip.finance.entries.length === 0 ? (
              <p className="companion-vault-meta">No expenses recorded yet.</p>
            ) : (
              <ul className="companion-finance-list">
                {trip.finance.entries.map((entry) => {
                  const payer =
                    trip.finance!.members.find(
                      (m) => m.id === entry.paid_by_member_id,
                    )?.name ?? "Member";
                  return (
                    <li key={entry.id}>
                      <div>
                        <strong>{entry.title}</strong>
                        <small>
                          {[
                            entry.category,
                            `Paid by ${payer}`,
                            entry.expense_date,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </small>
                      </div>
                      <div className="companion-finance-amount">
                        <strong>
                          {formatMinorAmount(
                            entry.amount_minor,
                            entry.currency,
                          )}
                        </strong>
                        {entry.currency !==
                          trip.finance!.tracker.base_currency && (
                          <small>
                            {formatMinorAmount(
                              entry.base_amount_minor,
                              trip.finance!.tracker.base_currency,
                            )}
                          </small>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </section>
      )}
      {emailViewerBooking && (
        <VaultEmailViewerModal
          booking={emailViewerBooking}
          emailFetchUrl={`/api/trip-share/${encodeURIComponent(token)}/bookings/${emailViewerBooking.id}/email`}
          onEmailLoaded={(bookingId, payload) => {
            setState((curr) => {
              if (curr.status !== "unlocked" || !curr.trip.vault) return curr;
              return {
                ...curr,
                trip: {
                  ...curr.trip,
                  vault: {
                    ...curr.trip.vault,
                    bookings: curr.trip.vault.bookings.map((b) =>
                      b.id === bookingId
                        ? {
                            ...b,
                            email_text_body: payload.email_text_body,
                            email_html_snapshot: payload.email_html_snapshot,
                          }
                        : b,
                    ),
                  },
                },
              };
            });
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
