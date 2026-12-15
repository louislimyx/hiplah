"use client";

import { useEffect, useState, type FormEvent } from "react";
import TripPlanWorkspace from "@/components/TripPlanWorkspace";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import type { PlanDetail } from "@/lib/plan-types";

type CompanionDetail = PlanDetail & {
  companionName: string;
  isOwner: boolean;
};

export default function PlanCompanion({ planToken }: { planToken: string }) {
  const [detail, setDetail] = useState<CompanionDetail | null>(null);
  const [active, setActive] = useState<boolean | null>(null);
  const [title, setTitle] = useState("Plan");
  const [name, setName] = useState("");
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [working, setWorking] = useState(false);
  const [editingStops, setEditingStops] = useState(false);
  const apiBase = `/api/plan-share/${encodeURIComponent(planToken)}`;

  useEffect(() => {
    let cancelled = false;
    void fetch(apiBase)
      .then(async (response) => {
        const payload = (await response.json()) as CompanionDetail & {
          active?: boolean;
          title?: string;
          error?: string;
        };
        if (cancelled) return;
        if (response.ok) setDetail(payload);
        else {
          setActive(payload.active === true);
          if (payload.title) setTitle(payload.title);
          if (payload.error && payload.active !== true) setError(payload.error);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setActive(true);
          setError("Unable to open this plan.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiBase]);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    setWorking(true);
    setError("");
    try {
      const response = await fetch(`${apiBase}/unlock`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, pin }),
      });
      const payload = (await response.json()) as CompanionDetail & { error?: string };
      if (!response.ok) throw new Error(payload.error ?? "Unable to unlock this plan.");
      setDetail(payload);
      setPin("");
    } catch (unlockError) {
      setError(
        unlockError instanceof Error
          ? unlockError.message
          : "Unable to unlock this plan.",
      );
    } finally {
      setWorking(false);
    }
  }

  async function lock() {
    await fetch(`${apiBase}/lock`, { method: "POST" });
    setDetail(null);
    setPin("");
    setActive(true);
    setError("");
  }

  async function finishEditing() {
    try {
      const response = await fetch(apiBase);
      const payload = (await response.json()) as CompanionDetail & { error?: string };
      if (response.ok && payload.plan) {
        setDetail(payload);
      } else {
        setError(payload.error ?? "Unable to refresh this plan.");
      }
    } catch {
      setError("Unable to refresh this plan.");
    } finally {
      setEditingStops(false);
    }
  }

  if (detail) {
    if (!editingStops) {
      return (
        <main className="plan-shell plan-companion-view">
          <header className="plan-companion-header">
            <span className="plan-companion-wordmark">hiplah</span>
            <div className="plan-companion-identity">
              <span>Viewing as {detail.companionName || "Guest"}</span>
              <button type="button" onClick={() => void lock()}>Lock</button>
            </div>
          </header>
          <TripPlanOptionCView
            plan={detail.plan}
            days={detail.days}
            stops={detail.stops}
            heroActions={
              <button type="button" onClick={() => setEditingStops(true)}>
                Edit Stops
              </button>
            }
          />
        </main>
      );
    }
    return (
      <>
        <TripPlanWorkspace
          planId={planToken}
          initialDetail={detail}
          displayName={null}
          username={null}
          avatarUrl={null}
          email={null}
          favoriteCountries={[]}
          companionMode
          companionName={detail.companionName}
          onLock={() => void lock()}
          onFinishEditing={() => void finishEditing()}
          apiBase={apiBase}
        />
      </>
    );
  }

  if (active === false) {
    return (
      <main className="plan-unlock-shell">
        <section className="plan-unlock-card">
          <span className="plan-companion-wordmark">hiplah</span>
          <h1>This plan link is not active.</h1>
          <p>Ask the plan owner for a new companion link.</p>
        </section>
      </main>
    );
  }

  return (
    <main className="plan-unlock-shell">
      <form className="plan-unlock-card" onSubmit={unlock}>
        <span className="plan-companion-wordmark">hiplah</span>
        <p className="plan-kicker">COMPANION ACCESS</p>
        <h1>{title}</h1>
        <label className="plan-field">
          <span>Your name</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value.slice(0, 40))}
            autoComplete="name"
            required
          />
        </label>
        <label className="plan-field">
          <span>Plan PIN</span>
          <input
            type="password"
            inputMode="numeric"
            pattern="[0-9]*"
            minLength={4}
            maxLength={8}
            value={pin}
            onChange={(event) => setPin(event.target.value.replace(/\D/g, "").slice(0, 8))}
            autoComplete="off"
            required
          />
        </label>
        {error && <p className="plan-error" role="alert">{error}</p>}
        <button className="plan-primary-button" type="submit" disabled={working}>
          {working ? "Unlocking..." : "Unlock Plan"}
        </button>
        <p className="plan-unlock-helper">
          No hiplah account needed. Your name appears beside stops you add.
        </p>
      </form>
    </main>
  );
}
