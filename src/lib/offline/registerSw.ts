"use client";

const SW_OP_TIMEOUT_MS = 3_000;
const IS_DEV = process.env.NODE_ENV === "development";

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null =
  null;
let devCleanupPromise: Promise<void> | null = null;

function cleanupDevServiceWorkerAndCaches(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (!devCleanupPromise) {
    devCleanupPromise = (async () => {
      try {
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((reg) => reg.unregister().catch(() => false)));
        }
      } catch {
        // ignore
      }
      try {
        if ("caches" in window) {
          const keys = await window.caches.keys();
          await Promise.all(
            keys
              .filter(
                (key) =>
                  key.startsWith("hiplah-static-") ||
                  key.startsWith("hiplah-pages-"),
              )
              .map((key) => window.caches.delete(key).catch(() => false)),
          );
        }
      } catch {
        // ignore
      }
    })();
  }
  return devCleanupPromise;
}

function raceTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
  return new Promise<T>((resolve) => {
    const timer = window.setTimeout(() => resolve(fallback), ms);
    promise.then(
      (val) => {
        window.clearTimeout(timer);
        resolve(val);
      },
      () => {
        window.clearTimeout(timer);
        resolve(fallback);
      },
    );
  });
}

export function registerOfflineServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }
  if (IS_DEV) {
    void cleanupDevServiceWorkerAndCaches();
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    const reg = navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => null);
    swRegistrationPromise = raceTimeout(reg, SW_OP_TIMEOUT_MS, null);
  }
  return swRegistrationPromise;
}

async function postMessageToSw(message: Record<string, unknown>): Promise<boolean> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return false;
  }
  try {
    const registration = await raceTimeout(
      registerOfflineServiceWorker(),
      SW_OP_TIMEOUT_MS,
      null,
    );
    const target =
      navigator.serviceWorker.controller ||
      (registration && registration.active) ||
      (registration && registration.waiting) ||
      (registration && registration.installing) ||
      null;
    if (target) {
      target.postMessage(message);
      return true;
    }
  } catch {
    // Best-effort only; never block downloads
  }
  return false;
}

const PAGES_CACHE_NAME = "hiplah-pages-v3";

export async function cacheOfflineUrls(urls: string[]): Promise<boolean> {
  if (IS_DEV || urls.length === 0) return false;
  return postMessageToSw({ type: "CACHE_URLS", urls });
}

export async function warmOfflineAppShell(): Promise<boolean> {
  if (IS_DEV) return false;
  return postMessageToSw({ type: "WARM_OFFLINE_APP" });
}

export async function clearPrivateSwCaches(): Promise<void> {
  await postMessageToSw({ type: "CLEAR_PRIVATE_CACHES" });
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const keys = await raceTimeout(
        window.caches.keys(),
        SW_OP_TIMEOUT_MS,
        [] as string[],
      );
      await Promise.all(
        keys
          .filter((key) => key.startsWith("hiplah-pages-"))
          .map((key) =>
            raceTimeout(window.caches.delete(key), SW_OP_TIMEOUT_MS, false),
          ),
      );
    } catch {
      // ignore
    }
  }
}

export async function evictSwUrl(url: string): Promise<void> {
  await postMessageToSw({ type: "EVICT_URL", url });
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const cache = await raceTimeout(
        window.caches.open(PAGES_CACHE_NAME),
        SW_OP_TIMEOUT_MS,
        null,
      );
      if (cache) {
        const parsed = new URL(url, window.location.origin);
        await cache.delete(parsed.pathname);
        await cache.delete(parsed.href);
      }
    } catch {
      // ignore
    }
  }
}

export function isIosSafariNonStandalone(): boolean {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return false;
  }
  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua);
  if (!isIos) return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  const isStandalone =
    Boolean(window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
    nav.standalone === true;
  return !isStandalone;
}

export function getOfflineEnvironmentDiagnostics(): {
  serviceWorkerSupported: boolean;
  serviceWorkerControlled: boolean;
  indexedDbSupported: boolean;
  online: boolean;
} {
  if (typeof window === "undefined" || typeof navigator === "undefined") {
    return {
      serviceWorkerSupported: false,
      serviceWorkerControlled: false,
      indexedDbSupported: false,
      online: true,
    };
  }
  const swSupported = "serviceWorker" in navigator;
  return {
    serviceWorkerSupported: swSupported,
    serviceWorkerControlled: swSupported && Boolean(navigator.serviceWorker.controller),
    indexedDbSupported: "indexedDB" in window,
    online: navigator.onLine,
  };
}
