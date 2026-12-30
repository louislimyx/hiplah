import { expect, test } from "@playwright/test";

test.use({ serviceWorkers: "allow" });

test.describe("Cold-start offline PWA boot", () => {
  test("precaches /offline and its static chunks on /, then boots cleanly to /offline in Airplane Mode", async ({
    page,
    context,
    browserName,
  }) => {
    // WebKit on Windows Playwright does not reliably support SW fetch interception under setOffline(true)
    test.skip(
      browserName === "webkit",
      "Playwright WebKit SW offline interception is Chromium-verified.",
    );

    const pageErrors: string[] = [];
    page.on("pageerror", (err) => {
      pageErrors.push(err.message);
    });

    // 1. Visit "/" online WITHOUT ever visiting "/offline"
    await page.goto("/", { waitUntil: "load" });

    // 2. Wait for Service Worker registration, activation, and control
    const swState = await page.evaluate(async () => {
      if (!("serviceWorker" in navigator)) {
        return { supported: false, controlled: false };
      }
      const reg = await navigator.serviceWorker.ready;
      if (!navigator.serviceWorker.controller) {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(resolve, 4000);
          navigator.serviceWorker.addEventListener(
            "controllerchange",
            () => {
              window.clearTimeout(timer);
              resolve();
            },
            { once: true },
          );
        });
      }
      return {
        supported: true,
        controlled: Boolean(navigator.serviceWorker.controller),
        scriptURL: reg.active?.scriptURL ?? null,
      };
    });

    expect(swState.supported).toBe(true);
    expect(swState.controlled).toBe(true);
    expect(swState.scriptURL).toContain("/sw.js");

    // 3. Verify /offline HTML AND every referenced /_next/static/* asset is cached
    const cacheAudit = await page.evaluate(async () => {
      const pagesCache = await caches.open("hiplah-pages-v3");
      const staticCache = await caches.open("hiplah-static-v3");
      const offlineHtmlRes = await pagesCache.match("/offline", {
        ignoreSearch: true,
      });
      if (!offlineHtmlRes) {
        return {
          hasOfflineHtml: false,
          expectedAssets: [] as string[],
          missingAssets: [] as string[],
          hasPdfWorker: false,
        };
      }
      const html = await offlineHtmlRes.text();
      const pattern =
        /\/_next\/static\/[^"'\s<>\\)]+?\.(?:js|css|woff2)(?:\?[^"'\s<>\\)]*)?/g;
      const expectedSet = new Set<string>();
      let match: RegExpExecArray | null;
      while ((match = pattern.exec(html)) !== null) {
        expectedSet.add(match[0]);
      }
      const expectedAssets = Array.from(expectedSet);
      const missingAssets: string[] = [];
      for (const asset of expectedAssets) {
        const hit = await staticCache.match(asset);
        if (!hit) missingAssets.push(asset);
      }
      const pdfWorkerHit = await staticCache.match("/pdf.worker.min.mjs");
      return {
        hasOfflineHtml: true,
        expectedAssets,
        missingAssets,
        hasPdfWorker: Boolean(pdfWorkerHit),
      };
    });

    expect(cacheAudit.hasOfflineHtml).toBe(true);
    expect(cacheAudit.expectedAssets.length).toBeGreaterThan(0);
    expect(cacheAudit.missingAssets).toEqual([]);
    expect(cacheAudit.hasPdfWorker).toBe(true);

    // 4. Flip browser context offline (Airplane Mode)
    await context.setOffline(true);

    // 5. Navigate directly to "/" (simulating tapping Home Screen icon offline)
    await page.goto("/", { waitUntil: "domcontentloaded" });

    // 6. Confirm Safari-safe redirect lands on /offline and hydrates interactively
    await expect(page).toHaveURL(/\/offline\/?$/, { timeout: 15_000 });
    await expect(
      page.getByRole("heading", { name: /Offline Packs/i }),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText("Opening Offline Packs...")).toHaveCount(0);
    expect(pageErrors).toEqual([]);

    await context.setOffline(false);
  });
});
