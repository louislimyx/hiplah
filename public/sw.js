// hiplah Native Offline PWA Service Worker (ES2019/2020 compatible, Next.js 16 Turbopack safe)
var STATIC_CACHE = "hiplah-static-v3";
var PAGES_CACHE = "hiplah-pages-v3";
var ALLOWED_CACHES = [STATIC_CACHE, PAGES_CACHE];

var STATIC_ASSET_PREFIXES = [
  "/_next/static/",
  "/icons/",
  "/manifest.webmanifest",
  "/pdf.worker.min.mjs",
  "/maplibre-gl-worker.mjs",
];

var OFFLINE_PAGE_PATTERNS = [
  /^\/offline\/?$/,
  /^\/finance\/[^/]+\/?$/,
  /^\/plan\/[^/]+\/?$/,
  /^\/vault\/[^/]+\/?$/,
];

var NEVER_CACHE_PREFIXES = [
  "/api/vault/attachments/",
  "/api/vault/companion/",
  "/api/uploads/video/",
  "/api/auth/",
  "/api/photos/",
  "/auth/",
  "/c/",
];

function isNeverCachePath(pathname) {
  for (var i = 0; i < NEVER_CACHE_PREFIXES.length; i += 1) {
    if (pathname.indexOf(NEVER_CACHE_PREFIXES[i]) === 0) return true;
  }
  return false;
}

function isStaticAsset(pathname) {
  for (var i = 0; i < STATIC_ASSET_PREFIXES.length; i += 1) {
    if (pathname.indexOf(STATIC_ASSET_PREFIXES[i]) === 0) return true;
  }
  return false;
}

function isOfflineEligiblePage(pathname) {
  for (var i = 0; i < OFFLINE_PAGE_PATTERNS.length; i += 1) {
    if (OFFLINE_PAGE_PATTERNS[i].test(pathname)) return true;
  }
  return false;
}

function cacheSingleUrlResilient(rawUrl) {
  if (typeof rawUrl !== "string") return Promise.resolve();
  var parsed;
  try {
    parsed = new URL(rawUrl, self.location.origin);
  } catch {
    return Promise.resolve();
  }
  if (parsed.origin !== self.location.origin || isNeverCachePath(parsed.pathname)) {
    return Promise.resolve();
  }
  var targetCacheName = isStaticAsset(parsed.pathname) ? STATIC_CACHE : PAGES_CACHE;
  return fetch(parsed.pathname, {
    credentials: "include",
    cache: "reload",
  })
    .then(function (res) {
      if (!res || !res.ok) return;
      return caches.open(targetCacheName).then(function (cache) {
        return cache.put(parsed.pathname, res.clone());
      });
    })
    .catch(function () {
      // Resilient per-URL warm: never abort install or message handling
    });
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    Promise.allSettled([
      cacheSingleUrlResilient("/pdf.worker.min.mjs"),
      cacheSingleUrlResilient("/offline"),
    ]).then(function () {
      return self.skipWaiting();
    }),
  );
});

self.addEventListener("activate", function (event) {
  event.waitUntil(
    caches
      .keys()
      .then(function (names) {
        return Promise.all(
          names
            .filter(function (name) {
              return ALLOWED_CACHES.indexOf(name) === -1;
            })
            .map(function (name) {
              return caches.delete(name);
            }),
        );
      })
      .then(function () {
        return self.clients.claim();
      }),
  );
});

self.addEventListener("fetch", function (event) {
  var request = event.request;
  if (request.method !== "GET") return;

  var url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.origin !== self.location.origin) return;
  if (isNeverCachePath(url.pathname)) return;

  // 1. Static assets: Cache-First
  if (isStaticAsset(url.pathname)) {
    event.respondWith(
      caches.open(STATIC_CACHE).then(function (cache) {
        return cache.match(request).then(function (cached) {
          if (cached) return cached;
          return fetch(request).then(function (response) {
            if (response && response.ok && response.type === "basic") {
              cache.put(request, response.clone()).catch(function () {});
            }
            return response;
          });
        });
      }),
    );
    return;
  }

  // 2. HTML navigations: Network-First with graceful fallback to /offline
  if (request.mode === "navigate") {
    event.respondWith(
      caches.open(PAGES_CACHE).then(function (cache) {
        return fetch(request)
          .then(function (response) {
            if (
              response &&
              response.ok &&
              response.type === "basic" &&
              isOfflineEligiblePage(url.pathname)
            ) {
              cache.put(url.pathname, response.clone()).catch(function () {});
            }
            return response;
          })
          .catch(function () {
            if (url.pathname === "/offline" || url.pathname === "/offline/") {
              return cache
                .match("/offline", { ignoreSearch: true })
                .then(function (hit) {
                  return hit || buildOfflineFallbackResponse();
                });
            }
            return cache
              .match(url.pathname)
              .then(function (hit) {
                return hit || cache.match(request);
              })
              .then(function (hit) {
                return hit || cache.match("/offline", { ignoreSearch: true });
              })
              .then(function (hit) {
                return hit || buildOfflineFallbackResponse();
              });
          });
      }),
    );
  }
});

function buildOfflineFallbackResponse() {
  return new Response(
    "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><title>Offline | hiplah</title><style>body{margin:0;background:#121212;color:#f7f6f2;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center}main{max-width:420px}h1{font-size:22px;margin:0 0 8px}p{color:#b5b0a7;font-size:14px;line-height:1.5}</style></head><body><main><h1>You are offline</h1><p>Open hiplah while online and download your Trip Pack in Offline Packs before traveling.</p></main></body></html>",
    {
      status: 503,
      headers: { "Content-Type": "text/html; charset=utf-8" },
    },
  );
}

self.addEventListener("message", function (event) {
  var data = event.data;
  if (!data || typeof data !== "object") return;

  if (data.type === "CACHE_URLS" && Array.isArray(data.urls)) {
    event.waitUntil(
      Promise.allSettled(
        data.urls.map(function (u) {
          return cacheSingleUrlResilient(u);
        }),
      ),
    );
    return;
  }

  if (data.type === "CLEAR_PRIVATE_CACHES") {
    event.waitUntil(caches.delete(PAGES_CACHE));
    return;
  }

  if (data.type === "EVICT_URL" && typeof data.url === "string") {
    event.waitUntil(
      caches.open(PAGES_CACHE).then(function (cache) {
        try {
          var parsed = new URL(data.url, self.location.origin);
          return Promise.all([
            cache.delete(parsed.pathname),
            cache.delete(parsed.href),
          ]);
        } catch {
          return undefined;
        }
      }),
    );
  }
});
