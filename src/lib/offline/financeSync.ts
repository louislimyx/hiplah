"use client";

import {
  deleteFinanceOutboxItem,
  listFinanceOutboxForScope,
  putFinanceOutboxItem,
  type FinanceOutboxItem,
} from "@/lib/offline/db";

const PENDING_PREFS_KEY = "hiplah:finance:pending_prefs_v1";

export function queueCurrencyPreferencesOffline(payload: {
  preferred_currency?: string;
  quick_converter_currency?: string | null;
}) {
  if (typeof window === "undefined") return;
  try {
    const existingRaw = window.localStorage.getItem(PENDING_PREFS_KEY);
    const existing = existingRaw
      ? (JSON.parse(existingRaw) as Record<string, unknown>)
      : {};
    window.localStorage.setItem(
      PENDING_PREFS_KEY,
      JSON.stringify({ ...existing, ...payload }),
    );
  } catch {
    // ignore
  }
}

export async function flushPendingCurrencyPreferences(): Promise<void> {
  if (typeof window === "undefined" || !navigator.onLine) return;
  try {
    const raw = window.localStorage.getItem(PENDING_PREFS_KEY);
    if (!raw) return;
    const payload = JSON.parse(raw) as Record<string, unknown>;
    const res = await fetch("/api/finance/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      window.localStorage.removeItem(PENDING_PREFS_KEY);
    }
  } catch {
    // Keep queued until next online event
  }
}

export type SyncScopeResult = {
  syncedCount: number;
  failedCount: number;
  authExpired: boolean;
  remainingItems: FinanceOutboxItem[];
};

const activeScopeSyncs = new Map<string, Promise<SyncScopeResult>>();

export async function syncFinanceOutboxForScope(
  scopeKey: string,
): Promise<SyncScopeResult> {
  const existing = activeScopeSyncs.get(scopeKey);
  if (existing) return existing;

  const task = (async (): Promise<SyncScopeResult> => {
    const items = (await listFinanceOutboxForScope(scopeKey)).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
    if (items.length === 0 || (typeof navigator !== "undefined" && !navigator.onLine)) {
      return {
        syncedCount: 0,
        failedCount: items.filter((i) => i.status === "failed").length,
        authExpired: false,
        remainingItems: items,
      };
    }

    let syncedCount = 0;
    let failedCount = 0;
    let authExpired = false;

    for (const item of items) {
      await putFinanceOutboxItem({
        ...item,
        status: "syncing",
        lastError: undefined,
      });

      try {
        const response = await fetch(item.endpointUrl, {
          method: item.method,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(item.body),
        });

        if (response.ok) {
          await deleteFinanceOutboxItem(item.clientTxId);
          syncedCount += 1;
          continue;
        }

        if (response.status === 401 || response.status === 403 || response.status === 404) {
          authExpired = true;
          const payload = (await response.json().catch(() => ({}))) as {
            error?: string;
          };
          await putFinanceOutboxItem({
            ...item,
            status: "failed",
            lastError:
              payload.error ??
              "Session expired or PIN changed. Unlock again to retry.",
          });
          failedCount += 1;
          break;
        }

        const payload = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        await putFinanceOutboxItem({
          ...item,
          status: "failed",
          lastError: payload.error ?? "Unable to sync this expense.",
        });
        failedCount += 1;
      } catch {
        // Network dropped mid-sync: revert to pending cleanly
        await putFinanceOutboxItem({
          ...item,
          status: "pending",
        });
        break;
      }
    }

    const remainingItems = (await listFinanceOutboxForScope(scopeKey)).sort(
      (a, b) => a.createdAt.localeCompare(b.createdAt),
    );

    return {
      syncedCount,
      failedCount,
      authExpired,
      remainingItems,
    };
  })();

  activeScopeSyncs.set(scopeKey, task);
  try {
    return await task;
  } finally {
    activeScopeSyncs.delete(scopeKey);
  }
}
