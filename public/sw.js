// hiplah Native Offline PWA Service Worker (ES2019/2020 compatible, Next.js 16 Turbopack safe)
var STATIC_CACHE = "hiplah-static-v3";
var PAGES_CACHE = "hiplah-pages-v3";
var ALLOWED_CACHES = [STATIC_CACHE, PAGES_CACHE];
var NAVIGATE_TIMEOUT_MS = 3000;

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

function extractStaticAssetUrlsFromHtml(html) {
  if (typeof html !== "string" || !html) return [];
  var seen = Object.create(null);
  var assets = [];
  var pattern = /\/_next\/static\/[^"'\s<>\\)]+?\.(?:js|css|woff2)(?:\?[^"'\s<>\\)]*)?/g;
  var match;
  while ((match = pattern.exec(html)) !== null) {
    var candidate = match[0];
    if (!seen[candidate]) {
      seen[candidate] = true;
      assets.push(candidate);
    }
  }
  return assets;
}

function cacheStaticAssetIfMissing(cache, assetPath) {
  if (typeof assetPath !== "string" || !assetPath) return Promise.resolve();
  var parsed;
  try {
    parsed = new URL(assetPath, self.location.origin);
  } catch {
    return Promise.resolve();
  }
  if (parsed.origin !== self.location.origin || !isStaticAsset(parsed.pathname)) {
    return Promise.resolve();
  }
  var key = parsed.pathname + parsed.search;
  return cache
    .match(key)
    .then(function (existing) {
      if (existing) return;
      return fetch(key, { credentials: "same-origin", cache: "no-cache" }).then(
        function (res) {
          if (res && res.ok && res.type === "basic") {
            return cache.put(key, res.clone());
          }
        },
      );
    })
    .catch(function () {
      // Resilient per-asset warm: never abort install or message handling
    });
}

function warmAssetsFromHtml(html) {
  var assets = extractStaticAssetUrlsFromHtml(html);
  if (assets.indexOf("/pdf.worker.min.mjs") === -1) {
    assets.push("/pdf.worker.min.mjs");
  }
  return caches.open(STATIC_CACHE).then(function (staticCache) {
    return Promise.allSettled(
      assets.map(function (assetPath) {
        return cacheStaticAssetIfMissing(staticCache, assetPath);
      }),
    );
  });
}

function cacheOfflineRouteWithAssets() {
  return fetch("/offline", {
    credentials: "include",
    cache: "reload",
  })
    .then(function (res) {
      if (!res || !res.ok) return;
      var htmlClone = res.clone();
      var cacheWrite = caches.open(PAGES_CACHE).then(function (cache) {
        return cache.put("/offline", res.clone());
      });
      var assetsWrite = htmlClone
        .text()
        .then(function (html) {
          return warmAssetsFromHtml(html);
        })
        .catch(function () {});
      return Promise.allSettled([cacheWrite, assetsWrite]);
    })
    .catch(function () {
      // Resilient: also ensure pdf worker is cached if possible
      return caches.open(STATIC_CACHE).then(function (staticCache) {
        return cacheStaticAssetIfMissing(staticCache, "/pdf.worker.min.mjs");
      });
    });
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
  if (parsed.pathname === "/offline" || parsed.pathname === "/offline/") {
    return cacheOfflineRouteWithAssets();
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

function fetchWithTimeout(request, timeoutMs) {
  if (typeof AbortController === "undefined") {
    return fetch(request);
  }
  var controller = new AbortController();
  var timer = setTimeout(function () {
    controller.abort();
  }, timeoutMs);
  return fetch(request, { signal: controller.signal }).then(
    function (res) {
      clearTimeout(timer);
      return res;
    },
    function (err) {
      clearTimeout(timer);
      throw err;
    },
  );
}

self.addEventListener("install", function (event) {
  event.waitUntil(
    cacheOfflineRouteWithAssets().then(function () {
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

  // 2. HTML navigations: Network-First with 3s lie-fi timeout and Safari-safe /offline redirect
  if (request.mode === "navigate") {
    event.respondWith(
      caches.open(PAGES_CACHE).then(function (cache) {
        return fetchWithTimeout(request, NAVIGATE_TIMEOUT_MS)
          .then(function (response) {
            if (
              response &&
              response.ok &&
              response.type === "basic" &&
              isOfflineEligiblePage(url.pathname)
            ) {
              cache.put(url.pathname, response.clone()).catch(function () {});
              if (url.pathname === "/offline" || url.pathname === "/offline/") {
                var htmlCopy = response.clone();
                event.waitUntil(
                  htmlCopy
                    .text()
                    .then(function (html) {
                      return warmAssetsFromHtml(html);
                    })
                    .catch(function () {}),
                );
              }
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

            if (isOfflineEligiblePage(url.pathname)) {
              return cache
                .match(url.pathname)
                .then(function (hit) {
                  return hit || cache.match(request);
                })
                .then(function (hit) {
                  if (hit) return hit;
                  return resolveOfflineRedirectOrFallback(cache);
                });
            }

            return resolveOfflineRedirectOrFallback(cache);
          });
      }),
    );
  }
});

function resolveOfflineRedirectOrFallback(cache) {
  return cache.match("/offline", { ignoreSearch: true }).then(function (hit) {
    if (hit) return buildOfflineRedirectShimResponse();
    return buildOfflineFallbackResponse();
  });
}

function buildOfflineRedirectShimResponse() {
  return new Response(
    "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' content='width=device-width,initial-scale=1'><meta http-equiv='refresh' content='0;url=/offline'><title>Opening Offline Packs | hiplah</title><style>body{margin:0;background:#121212;color:#f7f6f2;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:24px;text-align:center}p{color:#b5b0a7;font-size:14px}a{color:#d6c7a9}</style><script>window.location.replace('/offline');</script></head><body><main><p>Opening Offline Packs... <a href='/offline'>Continue</a></p></main></body></html>",
    {
      status: 200,
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      },
    },
  );
}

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

  if (data.type === "WARM_OFFLINE_APP") {
    event.waitUntil(cacheOfflineRouteWithAssets());
    return;
  }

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
