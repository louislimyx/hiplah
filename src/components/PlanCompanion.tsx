"use client";

import { useEffect, useState, type FormEvent } from "react";
import { useOnlineStatus } from "@/components/OfflineProvider";
import SaveOfflineControl from "@/components/SaveOfflineControl";
import TripPlanWorkspace from "@/components/TripPlanWorkspace";
import TripPlanOptionCView from "@/components/TripPlanOptionCView";
import {
  clearCompanionScope,
  deletePlanSnapshot,
  getPlanSnapshot,
  putPlanSnapshot,
  requestPersistentStorage,
} from "@/lib/offline/db";
import { cacheOfflineUrls, evictSwUrl } from "@/lib/offline/registerSw";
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
  const companionScopeKey = `companion:${planToken}`;
  const companionRouteUrl = `/plan/${encodeURIComponent(planToken)}`;
  const online = useOnlineStatus();
  const [offlineSavedAt, setOfflineSavedAt] = useState<string | null>(null);
  const [savingOffline, setSavingOffline] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void getPlanSnapshot<CompanionDetail>(companionScopeKey).then((snap) => {
      if (cancelled || !snap) return;
      setOfflineSavedAt(snap.savedAt);
      if (!navigator.onLine) {
        setDetail(snap.payload);
      }
    });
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
          if (response.status === 401 || response.status === 403 || response.status === 404) {
            void clearCompanionScope(companionScopeKey, companionRouteUrl);
            setOfflineSavedAt(null);
          }
          setActive(payload.active === true);
          if (payload.title) setTitle(payload.title);
          if (payload.error && payload.active !== true) setError(payload.error);
        }
      })
      .catch(async () => {
        const snap = await getPlanSnapshot<CompanionDetail>(companionScopeKey);
        if (!cancelled && snap) {
          setDetail(snap.payload);
          setOfflineSavedAt(snap.savedAt);
          return;
        }
        if (!cancelled) {
          setActive(true);
          setError("Unable to open this plan.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [apiBase, companionRouteUrl, companionScopeKey]);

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

  async function handleSaveCompanionPlanOffline() {
    if (!detail || savingOffline || !online) return;
    setSavingOffline(true);
    try {
      const nowIso = new Date().toISOString();
      await putPlanSnapshot({
        scopeKey: companionScopeKey,
        planId: detail.plan.id,
        mode: "companion",
        title: detail.plan.title,
        savedAt: nowIso,
        payload: detail,
      });
      await cacheOfflineUrls([companionRouteUrl]).catch(() => false);
      requestPersistentStorage();
      setOfflineSavedAt(nowIso);
    } finally {
      setSavingOffline(false);
    }
  }

  async function handleRemoveCompanionPlanOffline() {
    await deletePlanSnapshot(companionScopeKey);
    await evictSwUrl(companionRouteUrl);
    setOfflineSavedAt(null);
  }

  async function lock() {
    await clearCompanionScope(companionScopeKey, companionRouteUrl);
    setOfflineSavedAt(null);
    await fetch(`${apiBase}/lock`, { method: "POST" }).catch(() => {});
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
          {!online && (
            <div className="offline-status-banner" role="status" style={{ maxWidth: 1160, margin: "0 auto 14px" }}>
              <div className="offline-status-banner-copy">
                Offline mode
                {offlineSavedAt
                  ? ` · Saved ${new Date(offlineSavedAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })}`
                  : ""}{" "}
                · Viewing saved itinerary
              </div>
            </div>
          )}
          <TripPlanOptionCView
            plan={detail.plan}
            days={detail.days}
            stops={detail.stops}
            heroActions={
              <>
                <SaveOfflineControl
                  savedAt={offlineSavedAt}
                  online={online}
                  saving={savingOffline}
                  onSave={handleSaveCompanionPlanOffline}
                  onRemove={handleRemoveCompanionPlanOffline}
                />
                {online && (
                  <button type="button" onClick={() => setEditingStops(true)}>
                    Edit Stops
                  </button>
                )}
              </>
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
