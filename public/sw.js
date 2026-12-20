// hiplah Native Offline PWA Service Worker (Next.js 16 Turbopack compatible)
const STATIC_CACHE = "hiplah-static-v2";
const PAGES_CACHE = "hiplah-pages-v2";
const ALLOWED_CACHES = new Set([STATIC_CACHE, PAGES_CACHE]);

const STATIC_ASSET_PREFIXES = [
  "/_next/static/",
  "/icons/",
  "/manifest.webmanifest",
  "/pdf.worker.min.mjs",
];

const OFFLINE_PAGE_PATTERNS = [
  /^\/offline\/?$/,
  /^\/finance\/[^/]+\/?$/,
  /^\/plan\/[^/]+\/?$/,
  /^\/vault\/[^/]+\/?$/,
];

const NEVER_CACHE_PREFIXES = [
  "/api/vault/attachments/",
  "/api/vault/companion/",
  "/api/auth/",
  "/api/photos/",
  "/auth/",
  "/c/",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const staticCache = await caches.open(STATIC_CACHE);
        await staticCache.addAll(["/pdf.worker.min.mjs"]).catch(() => {});
        const pagesCache = await caches.open(PAGES_CACHE);
        const offlineRes = await fetch("/offline", { cache: "no-store" });
        if (offlineRes && offlineRes.ok) {
          await pagesCache.put("/offline", offlineRes.clone());
        }
      } catch {
        // Ignore install warm failures
      }
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(
        names
          .filter((name) => !ALLOWED_CACHES.has(name))
          .map((name) => caches.delete(name)),
      );
      await self.clients.claim();
    })(),
  );
});

function isNeverCachePath(pathname) {
  return NEVER_CACHE_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isStaticAsset(pathname) {
  return STATIC_ASSET_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

function isOfflineEligiblePage(pathname) {
  return OFFLINE_PAGE_PATTERNS.some((pattern) => pattern.test(pathname));
}

self.addEventListener("fetch", (event) => {
  const { request } = event;

  // Never cache mutations
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  // Only handle same-origin requests
  if (url.origin !== self.location.origin) return;

  // Strict security exclusions
  if (isNeverCachePath(url.pathname)) return;

  // 1. Static assets (JS/CSS bundles, icons, manifest, self-hosted pdf.worker.min.mjs): Cache-First
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(STATIC_CACHE);
        const cached = await cache.match(request);
        if (cached) return cached;
        const response = await fetch(request);
        if (response && response.ok && response.type === "basic") {
          cache.put(request, response.clone()).catch(() => {});
        }
        return response;
      })(),
    );
    return;
  }

  // 2. HTML page navigations: Network-First with graceful fallback to /offline (zero dead ends)
  if (request.mode === "navigate") {
    event.respondWith(
      (async () => {
        const cache = await caches.open(PAGES_CACHE);
        try {
          const response = await fetch(request);
          if (
            response &&
            response.ok &&
            response.type === "basic" &&
            isOfflineEligiblePage(url.pathname)
          ) {
            cache.put(url.pathname, response.clone()).catch(() => {});
          }
          return response;
        } catch {
          // Match /offline?trip=... cleanly via ignoreSearch on /offline
          if (url.pathname === "/offline" || url.pathname === "/offline/") {
            const cachedOffline = await cache.match("/offline", {
              ignoreSearch: true,
            });
            if (cachedOffline) return cachedOffline;
          }
          // Try exact route match (e.g. companion /vault/:token, /plan/:token, /finance/:token)
          const cachedRoute =
            (await cache.match(url.pathname)) || (await cache.match(request));
          if (cachedRoute) return cachedRoute;
          // Fall back ANY failed offline navigation to cached /offline hub
          const fallbackOffline = await cache.match("/offline", {
            ignoreSearch: true,
          });
          if (fallbackOffline) return fallbackOffline;
          return new Response(
            "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Offline | hiplah</title><style>body{margin:0;background:#121212;color:#f7f6f2;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center}main{max-width:420px}h1{font-size:22px;margin:0 0 8px}p{color:#b5b0a7;font-size:14px;line-height:1.5}</style></head><body><main><h1>You are offline</h1><p>Open hiplah while online and download your Trip Pack in Offline Packs before traveling.</p></main></body></html>",
            {
              status: 503,
              headers: { "Content-Type": "text/html; charset=utf-8" },
            },
          );
        }
      })(),
    );
  }
});

self.addEventListener("message", (event) => {
  const data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "CACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(
      (async () => {
        const pageCache = await caches.open(PAGES_CACHE);
        const staticCache = await caches.open(STATIC_CACHE);
        for (const rawUrl of data.urls) {
          if (typeof rawUrl !== "string") continue;
          try {
            const parsed = new URL(rawUrl, self.location.origin);
            if (
              parsed.origin !== self.location.origin ||
              isNeverCachePath(parsed.pathname)
            ) {
              continue;
            }
            const res = await fetch(parsed.pathname, {
              credentials: "include",
              cache: "no-store",
            });
            if (res && res.ok) {
              const targetCache = isStaticAsset(parsed.pathname)
                ? staticCache
                : pageCache;
              await targetCache.put(parsed.pathname, res.clone());
            }
          } catch {
            // Ignore individual warm failures
          }
        }
      })(),
    );
    return;
  }

  if (data.type === "CLEAR_PRIVATE_CACHES") {
    event.waitUntil(caches.delete(PAGES_CACHE));
    return;
  }

  if (data.type === "EVICT_URL" && typeof data.url === "string") {
    event.waitUntil(
      (async () => {
        const cache = await caches.open(PAGES_CACHE);
        try {
          const parsed = new URL(data.url, self.location.origin);
          await cache.delete(parsed.pathname);
          await cache.delete(parsed.href);
        } catch {
          // Ignore malformed URL
        }
      })(),
    );
  }
});
