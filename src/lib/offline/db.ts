"use client";

import {
  clearPrivateSwCaches,
  evictSwUrl,
} from "@/lib/offline/registerSw";

const DB_NAME = "hiplah_offline_v2";
const LEGACY_DB_NAME = "hiplah_offline_v1";
const DB_VERSION = 1;
const IDB_TIMEOUT_MS = 10_000;
const IDB_DELETE_TIMEOUT_MS = 4_000;

/**
 * Large raw video binaries are never cached in IndexedDB (hiplah_offline_v2);
 * poster thumbnails and small documents remain eligible.
 */
export function isOfflineCacheableMediaMime(mimeType: string | null | undefined): boolean {
  const base = (mimeType ?? "").split(";")[0]?.trim().toLowerCase() ?? "";
  return !base.startsWith("video/");
}

export type OfflineMode = "owner" | "companion";

export type TripPackRecord = {
  packId: string;
  title: string;
  subtitle: string | null;
  dateRange: string | null;
  savedAt: string;
  planId: string | null;
  vaultId: string | null;
  trackerId: string | null;
  summary: {
    planDays?: number;
    vaultBookings?: number;
    vaultFiles?: number;
    financeCurrency?: string;
  };
  totalBytes: number;
};

export type VaultSnapshotRecord<TPayload = unknown> = {
  scopeKey: string;
  vaultId: string;
  mode: OfflineMode;
  title: string;
  savedAt: string;
  payload: TPayload;
  attachmentCount: number;
  totalBytes: number;
};

export type VaultBlobRecord = {
  blobKey: string;
  scopeKey: string;
  attachmentId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  fileHash?: string | null;
  blob: Blob;
  savedAt: string;
};

export type PlanSnapshotRecord<TPayload = unknown> = {
  scopeKey: string;
  planId: string;
  mode: OfflineMode;
  title: string;
  savedAt: string;
  payload: TPayload;
};

export type FinanceSnapshotRecord<TPayload = unknown> = {
  scopeKey: string;
  trackerId: string;
  mode: OfflineMode;
  title: string;
  savedAt: string;
  payload: TPayload;
};

export type FinanceOutboxItem = {
  clientTxId: string;
  scopeKey: string;
  trackerId: string;
  mode: OfflineMode;
  financeToken?: string;
  endpointUrl: string;
  method: "POST";
  body: Record<string, unknown>;
  optimisticEntry: Record<string, unknown>;
  createdAt: string;
  status: "pending" | "syncing" | "failed";
  lastError?: string;
};

export type FxRatesCacheRecord = {
  key: "usd_rates";
  rates: Record<string, number>;
  updatedAt: string;
  fetchedAt: string;
  preferredCurrency?: string;
  quickConverterCurrency?: string | null;
};

const STORES = {
  tripPacks: "trip_packs",
  vaultSnapshots: "vault_snapshots",
  vaultBlobs: "vault_blobs",
  planSnapshots: "plan_snapshots",
  financeSnapshots: "finance_snapshots",
  financeOutbox: "finance_outbox",
  fxRatesCache: "fx_rates_cache",
} as const;

let cachedDb: IDBDatabase | null = null;
let cachedDbPromise: Promise<IDBDatabase> | null = null;
let legacyCleanupTriggered = false;

function withTimeout<T>(
  promise: Promise<T>,
  ms: number,
  timeoutMessage: string | (() => string),
  onTimeout?: () => void,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      try {
        onTimeout?.();
      } catch {
        // ignore cleanup errors
      }
      const msg =
        typeof timeoutMessage === "function" ? timeoutMessage() : timeoutMessage;
      reject(new Error(msg));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

function closeCachedDb() {
  if (cachedDb) {
    try {
      cachedDb.close();
    } catch {
      // ignore close errors
    }
    cachedDb = null;
  }
  cachedDbPromise = null;
}

function deleteDatabaseWithTimeout(
  dbName: string,
  timeoutMs: number = IDB_DELETE_TIMEOUT_MS,
): Promise<boolean> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timer);
      resolve(ok);
    };
    const timer = window.setTimeout(() => finish(false), timeoutMs);
    try {
      const req = window.indexedDB.deleteDatabase(dbName);
      req.onsuccess = () => finish(true);
      req.onerror = () => finish(false);
      req.onblocked = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

function scheduleLegacyDbCleanup() {
  if (legacyCleanupTriggered) return;
  legacyCleanupTriggered = true;
  // Fire-and-forget best-effort cleanup of old hiplah_offline_v1 database
  void deleteDatabaseWithTimeout(LEGACY_DB_NAME, IDB_DELETE_TIMEOUT_MS);
}

function openOfflineDbStrict(): Promise<IDBDatabase> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.reject(
      new Error("Offline storage (IndexedDB) is not available in this browser."),
    );
  }
  if (cachedDb) {
    return Promise.resolve(cachedDb);
  }
  if (cachedDbPromise) {
    return cachedDbPromise;
  }

  const lifecycleEvents: string[] = [];
  let settled = false;

  const openPromise = new Promise<IDBDatabase>((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = window.indexedDB.open(DB_NAME, DB_VERSION);
    } catch (err) {
      settled = true;
      cachedDbPromise = null;
      reject(
        err instanceof Error
          ? err
          : new Error("Unable to open offline storage."),
      );
      return;
    }

    // Strictly synchronous schema creation (zero awaits) for older Android Chromium
    request.onupgradeneeded = () => {
      lifecycleEvents.push("upgradeneeded");
      const db = request.result;
      if (!db.objectStoreNames.contains(STORES.tripPacks)) {
        db.createObjectStore(STORES.tripPacks, { keyPath: "packId" });
      }
      if (!db.objectStoreNames.contains(STORES.vaultSnapshots)) {
        db.createObjectStore(STORES.vaultSnapshots, { keyPath: "scopeKey" });
      }
      if (!db.objectStoreNames.contains(STORES.vaultBlobs)) {
        const blobStore = db.createObjectStore(STORES.vaultBlobs, {
          keyPath: "blobKey",
        });
        blobStore.createIndex("scopeKey", "scopeKey", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.planSnapshots)) {
        db.createObjectStore(STORES.planSnapshots, { keyPath: "scopeKey" });
      }
      if (!db.objectStoreNames.contains(STORES.financeSnapshots)) {
        db.createObjectStore(STORES.financeSnapshots, { keyPath: "scopeKey" });
      }
      if (!db.objectStoreNames.contains(STORES.financeOutbox)) {
        const outboxStore = db.createObjectStore(STORES.financeOutbox, {
          keyPath: "clientTxId",
        });
        outboxStore.createIndex("scopeKey", "scopeKey", { unique: false });
        outboxStore.createIndex("status", "status", { unique: false });
      }
      if (!db.objectStoreNames.contains(STORES.fxRatesCache)) {
        db.createObjectStore(STORES.fxRatesCache, { keyPath: "key" });
      }
    };

    request.onblocked = () => {
      lifecycleEvents.push("blocked");
      if (settled) return;
      settled = true;
      closeCachedDb();
      reject(
        new Error(
          `Storage is busy in another tab (events: ${lifecycleEvents.join(",")}). Close other hiplah tabs and try again.`,
        ),
      );
    };

    request.onsuccess = () => {
      lifecycleEvents.push("opened");
      const db = request.result;
      if (settled) {
        // Timed out earlier: close late-arriving handle so it never leaks or locks future opens
        try {
          db.close();
        } catch {
          // ignore
        }
        return;
      }
      settled = true;
      cachedDb = db;
      db.onversionchange = () => {
        closeCachedDb();
      };
      db.onclose = () => {
        if (cachedDb === db) {
          cachedDb = null;
        }
        cachedDbPromise = null;
      };
      scheduleLegacyDbCleanup();
      resolve(db);
    };

    request.onerror = () => {
      lifecycleEvents.push("error");
      if (settled) return;
      settled = true;
      cachedDbPromise = null;
      const baseMsg =
        request.error?.message ||
        "Unable to open offline storage on this device.";
      reject(
        new Error(`${baseMsg} (events: ${lifecycleEvents.join(",")})`),
      );
    };
  });

  const trackedPromise = withTimeout(
    openPromise,
    IDB_TIMEOUT_MS,
    () => {
      const trace =
        lifecycleEvents.length > 0 ? lifecycleEvents.join(",") : "none";
      return `Offline storage timed out while opening (events: ${trace}).`;
    },
    () => {
      settled = true;
      if (cachedDbPromise === trackedPromise) {
        cachedDbPromise = null;
      }
    },
  ).catch((err) => {
    settled = true;
    if (cachedDbPromise === trackedPromise) {
      cachedDbPromise = null;
    }
    throw err;
  });

  cachedDbPromise = trackedPromise;
  return trackedPromise;
}

async function openOfflineDbSafe(): Promise<IDBDatabase | null> {
  try {
    return await openOfflineDbStrict();
  } catch {
    return null;
  }
}

function wrapReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error("Storage read failed."));
  });
}

function waitTx(tx: IDBTransaction): Promise<void> {
  return withTimeout(
    new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error("Storage write failed."));
      tx.onabort = () =>
        reject(tx.error ?? new Error("Storage write was aborted."));
    }),
    IDB_TIMEOUT_MS,
    "Saving to device storage timed out.",
  );
}

async function getRecord<T>(
  storeName: string,
  key: IDBValidKey,
): Promise<T | null> {
  const db = await openOfflineDbSafe();
  if (!db) return null;
  try {
    const tx = db.transaction(storeName, "readonly");
    const result = await withTimeout(
      wrapReq<T | undefined>(tx.objectStore(storeName).get(key)),
      IDB_TIMEOUT_MS,
      "Storage read timed out.",
    );
    return result ?? null;
  } catch {
    return null;
  }
}

async function putRecordStrict<T>(storeName: string, value: T): Promise<void> {
  const db = await openOfflineDbStrict();
  const tx = db.transaction(storeName, "readwrite");
  tx.objectStore(storeName).put(value);
  await waitTx(tx);
}

async function putRecord<T>(storeName: string, value: T): Promise<boolean> {
  try {
    await putRecordStrict(storeName, value);
    return true;
  } catch {
    return false;
  }
}

async function deleteRecord(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openOfflineDbSafe();
  if (!db) return;
  try {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).delete(key);
    await waitTx(tx);
  } catch {
    // ignore
  }
}

async function getAllByIndex<T>(
  storeName: string,
  indexName: string,
  value: IDBValidKey,
): Promise<T[]> {
  const db = await openOfflineDbSafe();
  if (!db) return [];
  try {
    const tx = db.transaction(storeName, "readonly");
    const idx = tx.objectStore(storeName).index(indexName);
    return await withTimeout(
      wrapReq<T[]>(idx.getAll(value)),
      IDB_TIMEOUT_MS,
      "Storage read timed out.",
    );
  } catch {
    return [];
  }
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openOfflineDbSafe();
  if (!db) return [];
  try {
    const tx = db.transaction(storeName, "readonly");
    return await withTimeout(
      wrapReq<T[]>(tx.objectStore(storeName).getAll()),
      IDB_TIMEOUT_MS,
      "Storage read timed out.",
    );
  } catch {
    return [];
  }
}

async function deleteByIndex(
  storeName: string,
  indexName: string,
  value: IDBValidKey,
): Promise<void> {
  const db = await openOfflineDbSafe();
  if (!db) return;
  try {
    const tx = db.transaction(storeName, "readwrite");
    const store = tx.objectStore(storeName);
    const idx = store.index(indexName);
    const keys = await wrapReq<IDBValidKey[]>(idx.getAllKeys(value));
    for (const k of keys) {
      store.delete(k);
    }
    await waitTx(tx);
  } catch {
    // ignore
  }
}

// Trip packs
export const getTripPack = (packId: string) =>
  getRecord<TripPackRecord>(STORES.tripPacks, packId);

export const putTripPack = (record: TripPackRecord) =>
  putRecord(STORES.tripPacks, record);

export const putTripPackStrict = (record: TripPackRecord) =>
  putRecordStrict(STORES.tripPacks, record);

export const listTripPacks = () =>
  getAllFromStore<TripPackRecord>(STORES.tripPacks);

export const deleteTripPack = (packId: string) =>
  deleteRecord(STORES.tripPacks, packId);

// Vault snapshots & blobs
export const getVaultSnapshot = <T = unknown>(scopeKey: string) =>
  getRecord<VaultSnapshotRecord<T>>(STORES.vaultSnapshots, scopeKey);

export const putVaultSnapshot = <T = unknown>(record: VaultSnapshotRecord<T>) =>
  putRecord(STORES.vaultSnapshots, record);

export const putVaultSnapshotStrict = <T = unknown>(
  record: VaultSnapshotRecord<T>,
) => putRecordStrict(STORES.vaultSnapshots, record);

export async function deleteVaultSnapshotAndBlobs(
  scopeKey: string,
): Promise<void> {
  await deleteRecord(STORES.vaultSnapshots, scopeKey);
  await deleteByIndex(STORES.vaultBlobs, "scopeKey", scopeKey);
}

export const getVaultBlob = (scopeKey: string, attachmentId: string) =>
  getRecord<VaultBlobRecord>(STORES.vaultBlobs, `${scopeKey}:${attachmentId}`);

export const putVaultBlob = (record: VaultBlobRecord) =>
  putRecord(STORES.vaultBlobs, record);

export const putVaultBlobStrict = (record: VaultBlobRecord) =>
  putRecordStrict(STORES.vaultBlobs, record);

export const listVaultBlobsForScope = (scopeKey: string) =>
  getAllByIndex<VaultBlobRecord>(STORES.vaultBlobs, "scopeKey", scopeKey);

export const deleteVaultBlob = (scopeKey: string, attachmentId: string) =>
  deleteRecord(STORES.vaultBlobs, `${scopeKey}:${attachmentId}`);

// Plan snapshots
export const getPlanSnapshot = <T = unknown>(scopeKey: string) =>
  getRecord<PlanSnapshotRecord<T>>(STORES.planSnapshots, scopeKey);

export const putPlanSnapshot = <T = unknown>(record: PlanSnapshotRecord<T>) =>
  putRecord(STORES.planSnapshots, record);

export const putPlanSnapshotStrict = <T = unknown>(
  record: PlanSnapshotRecord<T>,
) => putRecordStrict(STORES.planSnapshots, record);

export const deletePlanSnapshot = (scopeKey: string) =>
  deleteRecord(STORES.planSnapshots, scopeKey);

// Finance snapshots
export const getFinanceSnapshot = <T = unknown>(scopeKey: string) =>
  getRecord<FinanceSnapshotRecord<T>>(STORES.financeSnapshots, scopeKey);

export const putFinanceSnapshot = <T = unknown>(
  record: FinanceSnapshotRecord<T>,
) => putRecord(STORES.financeSnapshots, record);

export const putFinanceSnapshotStrict = <T = unknown>(
  record: FinanceSnapshotRecord<T>,
) => putRecordStrict(STORES.financeSnapshots, record);

export const deleteFinanceSnapshot = (scopeKey: string) =>
  deleteRecord(STORES.financeSnapshots, scopeKey);

// Finance outbox
export const putFinanceOutboxItem = (item: FinanceOutboxItem) =>
  putRecord(STORES.financeOutbox, item);

export const deleteFinanceOutboxItem = (clientTxId: string) =>
  deleteRecord(STORES.financeOutbox, clientTxId);

export const listFinanceOutboxForScope = (scopeKey: string) =>
  getAllByIndex<FinanceOutboxItem>(STORES.financeOutbox, "scopeKey", scopeKey);

export const listAllFinanceOutboxItems = () =>
  getAllFromStore<FinanceOutboxItem>(STORES.financeOutbox);

// FX rates cache
export const getFxRatesCache = () =>
  getRecord<FxRatesCacheRecord>(STORES.fxRatesCache, "usd_rates");

export const putFxRatesCache = (record: FxRatesCacheRecord) =>
  putRecord(STORES.fxRatesCache, record);

// Privacy wipes & storage helpers
export async function clearAllOfflineData(): Promise<void> {
  const db = await openOfflineDbSafe();
  if (db) {
    try {
      const storeNames = Object.values(STORES);
      const tx = db.transaction(storeNames, "readwrite");
      for (const name of storeNames) {
        tx.objectStore(name).clear();
      }
      await waitTx(tx);
    } catch {
      // ignore
    }
  }
  closeCachedDb();
  await Promise.all([
    deleteDatabaseWithTimeout(DB_NAME, IDB_DELETE_TIMEOUT_MS),
    deleteDatabaseWithTimeout(LEGACY_DB_NAME, IDB_DELETE_TIMEOUT_MS),
    clearPrivateSwCaches(),
  ]);
}

/**
 * 1-tap recovery for stuck IndexedDB instances on older mobile browsers:
 * closes any cached handle, deletes both v2 and legacy v1 databases with a 4s
 * timeout so it can never hang, and clears private SW caches.
 */
export async function resetOfflineStorage(): Promise<void> {
  closeCachedDb();
  await Promise.all([
    deleteDatabaseWithTimeout(DB_NAME, IDB_DELETE_TIMEOUT_MS),
    deleteDatabaseWithTimeout(LEGACY_DB_NAME, IDB_DELETE_TIMEOUT_MS),
    clearPrivateSwCaches(),
  ]);
}

export async function clearCompanionScope(
  scopeKey: string,
  routeUrl?: string,
): Promise<void> {
  await Promise.all([
    deleteVaultSnapshotAndBlobs(scopeKey),
    deletePlanSnapshot(scopeKey),
    deleteFinanceSnapshot(scopeKey),
    deleteByIndex(STORES.financeOutbox, "scopeKey", scopeKey),
    routeUrl ? evictSwUrl(routeUrl) : Promise.resolve(),
  ]);
}

/**
 * Strictly fire-and-forget: never await in the download critical path because
 * older Android Chrome / WebViews can stall indefinitely on storage.persist().
 */
export function requestPersistentStorage(): void {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) {
    return;
  }
  try {
    void navigator.storage.persist().catch(() => false);
  } catch {
    // ignore
  }
}

export async function getOfflineStorageSummary(): Promise<{
  vaultCount: number;
  planCount: number;
  financeCount: number;
  totalBytes: number;
}> {
  const [vaults, plans, finances] = await Promise.all([
    getAllFromStore<VaultSnapshotRecord>(STORES.vaultSnapshots),
    getAllFromStore<PlanSnapshotRecord>(STORES.planSnapshots),
    getAllFromStore<FinanceSnapshotRecord>(STORES.financeSnapshots),
  ]);
  const vaultBytes = vaults.reduce((sum, v) => sum + (v.totalBytes || 0), 0);
  return {
    vaultCount: vaults.length,
    planCount: plans.length,
    financeCount: finances.length,
    totalBytes: vaultBytes,
  };
}
