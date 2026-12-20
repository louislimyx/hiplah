"use client";

let swRegistrationPromise: Promise<ServiceWorkerRegistration | null> | null =
  null;

export function registerOfflineServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) {
    return Promise.resolve(null);
  }
  if (!swRegistrationPromise) {
    swRegistrationPromise = navigator.serviceWorker
      .register("/sw.js", { scope: "/", updateViaCache: "none" })
      .catch(() => null);
  }
  return swRegistrationPromise;
}

async function postMessageToSw(message: Record<string, unknown>): Promise<void> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  try {
    const registration = await registerOfflineServiceWorker();
    const target =
      navigator.serviceWorker.controller ??
      registration?.active ??
      registration?.waiting ??
      registration?.installing;
    if (target) {
      target.postMessage(message);
    }
  } catch {
    // Ignore SW messaging failures
  }
}

export async function cacheOfflineUrls(urls: string[]): Promise<void> {
  if (urls.length === 0) return;
  await postMessageToSw({ type: "CACHE_URLS", urls });
}

export async function clearPrivateSwCaches(): Promise<void> {
  await postMessageToSw({ type: "CLEAR_PRIVATE_CACHES" });
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      await window.caches.delete("hiplah-pages-v2");
      await window.caches.delete("hiplah-pages-v1");
    } catch {
      // Ignore direct cache API errors
    }
  }
}

export async function evictSwUrl(url: string): Promise<void> {
  await postMessageToSw({ type: "EVICT_URL", url });
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const cache = await window.caches.open("hiplah-pages-v2");
      const parsed = new URL(url, window.location.origin);
      await cache.delete(parsed.pathname);
      await cache.delete(parsed.href);
    } catch {
      // Ignore direct cache API errors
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
  const isStandalone =
    window.matchMedia?.("(display-mode: standalone)").matches ||
    (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return !isStandalone;
}
