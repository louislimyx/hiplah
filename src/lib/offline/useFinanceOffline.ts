"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { computeBalancesAndSettlements } from "@/lib/financeMath";
import {
  deleteFinanceOutboxItem,
  deleteFinanceSnapshot,
  getFinanceSnapshot,
  listFinanceOutboxForScope,
  putFinanceOutboxItem,
  putFinanceSnapshot,
  requestPersistentStorage,
  type FinanceOutboxItem,
  type OfflineMode,
} from "@/lib/offline/db";
import { syncFinanceOutboxForScope } from "@/lib/offline/financeSync";
import { cacheOfflineUrls, evictSwUrl } from "@/lib/offline/registerSw";
import { useOnlineStatus } from "@/components/OfflineProvider";
import type { ExpenseEntry, ExpenseTrackerMember } from "@/lib/finance-types";

export function useFinanceOffline<
  TDetail extends {
    tracker: { id: string; title: string };
    members: ExpenseTrackerMember[];
    entries: ExpenseEntry[];
  },
>(params: {
  scopeKey: string;
  trackerId: string;
  mode: OfflineMode;
  routeUrl: string;
  refreshUrl: string;
  financeToken?: string;
  detail: TDetail | null;
  onHydratedFromServer: (fresh: TDetail) => void;
  onHydratedFromOffline?: (cached: TDetail) => void;
  onAuthExpired?: () => void;
}) {
  const {
    scopeKey,
    trackerId,
    mode,
    routeUrl,
    refreshUrl,
    financeToken,
    detail,
    onHydratedFromServer,
    onHydratedFromOffline,
    onAuthExpired,
  } = params;

  const online = useOnlineStatus();
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const [savingOffline, setSavingOffline] = useState(false);
  const [outboxItems, setOutboxItems] = useState<FinanceOutboxItem[]>([]);
  const [syncingOutbox, setSyncingOutbox] = useState(false);
  const detailRef = useRef(detail);
  const onHydratedFromOfflineRef = useRef(onHydratedFromOffline);

  useEffect(() => {
    detailRef.current = detail;
  }, [detail]);

  useEffect(() => {
    onHydratedFromOfflineRef.current = onHydratedFromOffline;
  }, [onHydratedFromOffline]);

  // Load existing offline snapshot status & pending outbox items on mount/scope change
  useEffect(() => {
    let active = true;
    const load = () => {
      void Promise.all([
        getFinanceSnapshot<TDetail>(scopeKey),
        listFinanceOutboxForScope(scopeKey),
      ]).then(([snap, items]) => {
        if (!active) return;
        if (snap) {
          setSavedAt(snap.savedAt);
          if (!navigator.onLine && !detailRef.current && onHydratedFromOfflineRef.current) {
            onHydratedFromOfflineRef.current(snap.payload);
          }
        }
        setOutboxItems(items.sort((a, b) => a.createdAt.localeCompare(b.createdAt)));
      });
    };
    const win = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof win.requestIdleCallback === "function") {
      const idleId = win.requestIdleCallback(load, { timeout: 1000 });
      return () => {
        active = false;
        win.cancelIdleCallback?.(idleId);
      };
    }
    const timer = window.setTimeout(load, 150);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [scopeKey]);

  // Quietly refresh saved snapshot whenever detail changes while online
  useEffect(() => {
    if (!savedAt || !online || !detail) return;
    let active = true;
    const timer = window.setTimeout(() => {
      if (!active) return;
      const nowIso = new Date().toISOString();
      void putFinanceSnapshot({
        scopeKey,
        trackerId,
        mode,
        title: detail.tracker.title,
        savedAt: nowIso,
        payload: detail,
      });
    }, 400);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [detail, mode, online, savedAt, scopeKey, trackerId]);

  const handleSaveOffline = useCallback(async () => {
    if (!detail || savingOffline) return;
    setSavingOffline(true);
    try {
      const nowIso = new Date().toISOString();
      await putFinanceSnapshot({
        scopeKey,
        trackerId,
        mode,
        title: detail.tracker.title,
        savedAt: nowIso,
        payload: detail,
      });
      await cacheOfflineUrls(
        mode === "owner" ? [routeUrl, "/dashboard/finance"] : [routeUrl],
      ).catch(() => false);
      requestPersistentStorage();
      setSavedAt(nowIso);
    } finally {
      setSavingOffline(false);
    }
  }, [detail, mode, routeUrl, savingOffline, scopeKey, trackerId]);

  const handleRemoveOffline = useCallback(async () => {
    await deleteFinanceSnapshot(scopeKey);
    await evictSwUrl(routeUrl);
    setSavedAt(null);
  }, [routeUrl, scopeKey]);

  const queueOfflineExpense = useCallback(
    async (queued: {
      clientTxId: string;
      endpointUrl: string;
      body: Record<string, unknown>;
      optimisticEntry: ExpenseEntry;
    }) => {
      const item: FinanceOutboxItem = {
        clientTxId: queued.clientTxId,
        scopeKey,
        trackerId,
        mode,
        financeToken,
        endpointUrl: queued.endpointUrl,
        method: "POST",
        body: queued.body,
        optimisticEntry: queued.optimisticEntry as unknown as Record<string, unknown>,
        createdAt: new Date().toISOString(),
        status: "pending",
      };
      await putFinanceOutboxItem(item);
      setOutboxItems((prev) => [...prev, item]);
    },
    [financeToken, mode, scopeKey, trackerId],
  );

  const discardPendingItem = useCallback(async (clientTxId: string) => {
    await deleteFinanceOutboxItem(clientTxId);
    setOutboxItems((prev) => prev.filter((i) => i.clientTxId !== clientTxId));
  }, []);

  const syncNow = useCallback(async () => {
    if (syncingOutbox || !navigator.onLine) return;
    setSyncingOutbox(true);
    try {
      const result = await syncFinanceOutboxForScope(scopeKey);
      setOutboxItems(result.remainingItems);
      if (result.authExpired && onAuthExpired) {
        onAuthExpired();
        return;
      }
      if (result.syncedCount > 0) {
        const res = await fetch(refreshUrl, {
          credentials: "include",
          cache: "no-store",
        });
        if (res.ok) {
          const fresh = (await res.json()) as TDetail;
          onHydratedFromServer(fresh);
        }
      }
    } finally {
      setSyncingOutbox(false);
    }
  }, [onAuthExpired, onHydratedFromServer, refreshUrl, scopeKey, syncingOutbox]);

  // Auto-sync on reconnect & visibilitychange
  useEffect(() => {
    if (outboxItems.length === 0) return;
    let timerId: number | null = null;
    if (online) {
      timerId = window.setTimeout(() => {
        void syncNow();
      }, 0);
    }
    const onVisible = () => {
      if (document.visibilityState === "visible" && navigator.onLine) {
        void syncNow();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [online, outboxItems.length, syncNow]);

  // Merge pending outbox entries + recalculate live balances & settlements
  const mergedView = useMemo(() => {
    if (!detail) return null;
    if (outboxItems.length === 0) {
      return {
        entries: detail.entries,
        pendingIds: new Set<string>(),
        liveCalc: null,
      };
    }
    const pendingEntries = outboxItems.map(
      (item) => item.optimisticEntry as unknown as ExpenseEntry,
    );
    const pendingIds = new Set(pendingEntries.map((e) => e.id));
    const combined = [...pendingEntries, ...detail.entries];
    const liveCalc = computeBalancesAndSettlements(
      detail.members.map((m) => m.id),
      combined,
    );
    return {
      entries: combined,
      pendingIds,
      liveCalc,
    };
  }, [detail, outboxItems]);

  return {
    online,
    savedAt,
    savingOffline,
    outboxItems,
    syncingOutbox,
    mergedView,
    handleSaveOffline,
    handleRemoveOffline,
    queueOfflineExpense,
    discardPendingItem,
    syncNow,
  };
}
