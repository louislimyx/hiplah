"use client";

import {
  clearPrivateSwCaches,
  evictSwUrl,
} from "@/lib/offline/registerSw";

const DB_NAME = "hiplah_offline_v1";
const DB_VERSION = 2;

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
  scopeKey: string; // owner:${vaultId} | companion:${vaultToken}
  vaultId: string;
  mode: OfflineMode;
  title: string;
  savedAt: string;
  payload: TPayload;
  attachmentCount: number;
  totalBytes: number;
};

export type VaultBlobRecord = {
  blobKey: string; // ${scopeKey}:${attachmentId}
  scopeKey: string;
  attachmentId: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  blob: Blob;
  savedAt: string;
};

export type PlanSnapshotRecord<TPayload = unknown> = {
  scopeKey: string; // owner:${planId} | companion:${planToken}
  planId: string;
  mode: OfflineMode;
  title: string;
  savedAt: string;
  payload: TPayload;
};

export type FinanceSnapshotRecord<TPayload = unknown> = {
  scopeKey: string; // owner:${trackerId} | companion:${financeToken}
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

let dbPromise: Promise<IDBDatabase | null> | null = null;

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  if (dbPromise) return dbPromise;

  dbPromise = new Promise((resolve) => {
    try {
      const request = window.indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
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
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => {
        dbPromise = null;
        resolve(null);
      };
    } catch {
      dbPromise = null;
      resolve(null);
    }
  });
  return dbPromise;
}

function wrapReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function waitTx(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

async function getRecord<T>(storeName: string, key: IDBValidKey): Promise<T | null> {
  const db = await openOfflineDb();
  if (!db) return null;
  try {
    const tx = db.transaction(storeName, "readonly");
    const result = await wrapReq<T | undefined>(tx.objectStore(storeName).get(key));
    return result ?? null;
  } catch {
    return null;
  }
}

async function putRecord<T>(storeName: string, value: T): Promise<boolean> {
  const db = await openOfflineDb();
  if (!db) return false;
  try {
    const tx = db.transaction(storeName, "readwrite");
    tx.objectStore(storeName).put(value);
    await waitTx(tx);
    return true;
  } catch {
    return false;
  }
}

async function deleteRecord(storeName: string, key: IDBValidKey): Promise<void> {
  const db = await openOfflineDb();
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
  const db = await openOfflineDb();
  if (!db) return [];
  try {
    const tx = db.transaction(storeName, "readonly");
    const idx = tx.objectStore(storeName).index(indexName);
    return await wrapReq<T[]>(idx.getAll(value));
  } catch {
    return [];
  }
}

async function getAllFromStore<T>(storeName: string): Promise<T[]> {
  const db = await openOfflineDb();
  if (!db) return [];
  try {
    const tx = db.transaction(storeName, "readonly");
    return await wrapReq<T[]>(tx.objectStore(storeName).getAll());
  } catch {
    return [];
  }
}

async function deleteByIndex(
  storeName: string,
  indexName: string,
  value: IDBValidKey,
): Promise<void> {
  const db = await openOfflineDb();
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

export const listTripPacks = () =>
  getAllFromStore<TripPackRecord>(STORES.tripPacks);

export const deleteTripPack = (packId: string) =>
  deleteRecord(STORES.tripPacks, packId);

// Vault snapshots & blobs
export const getVaultSnapshot = <T = unknown>(scopeKey: string) =>
  getRecord<VaultSnapshotRecord<T>>(STORES.vaultSnapshots, scopeKey);

export const putVaultSnapshot = <T = unknown>(record: VaultSnapshotRecord<T>) =>
  putRecord(STORES.vaultSnapshots, record);

export async function deleteVaultSnapshotAndBlobs(scopeKey: string): Promise<void> {
  await deleteRecord(STORES.vaultSnapshots, scopeKey);
  await deleteByIndex(STORES.vaultBlobs, "scopeKey", scopeKey);
}

export const getVaultBlob = (scopeKey: string, attachmentId: string) =>
  getRecord<VaultBlobRecord>(STORES.vaultBlobs, `${scopeKey}:${attachmentId}`);

export const putVaultBlob = (record: VaultBlobRecord) =>
  putRecord(STORES.vaultBlobs, record);

export const listVaultBlobsForScope = (scopeKey: string) =>
  getAllByIndex<VaultBlobRecord>(STORES.vaultBlobs, "scopeKey", scopeKey);

export const deleteVaultBlob = (scopeKey: string, attachmentId: string) =>
  deleteRecord(STORES.vaultBlobs, `${scopeKey}:${attachmentId}`);

// Plan snapshots
export const getPlanSnapshot = <T = unknown>(scopeKey: string) =>
  getRecord<PlanSnapshotRecord<T>>(STORES.planSnapshots, scopeKey);

export const putPlanSnapshot = <T = unknown>(record: PlanSnapshotRecord<T>) =>
  putRecord(STORES.planSnapshots, record);

export const deletePlanSnapshot = (scopeKey: string) =>
  deleteRecord(STORES.planSnapshots, scopeKey);

// Finance snapshots
export const getFinanceSnapshot = <T = unknown>(scopeKey: string) =>
  getRecord<FinanceSnapshotRecord<T>>(STORES.financeSnapshots, scopeKey);

export const putFinanceSnapshot = <T = unknown>(
  record: FinanceSnapshotRecord<T>,
) => putRecord(STORES.financeSnapshots, record);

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
  const db = await openOfflineDb();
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
  await clearPrivateSwCaches();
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

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) {
    return false;
  }
  try {
    return await navigator.storage.persist();
  } catch {
    return false;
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
