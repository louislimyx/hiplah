import type { Page } from "@playwright/test";

export const SAMPLE_ROUTES = [
  { name: "landing", path: "/" },
  { name: "chapter-gallery", path: "/demo/chapter" },
  { name: "chapter-book", path: "/demo/chapter?view=book" },
  { name: "plan", path: "/demo/plan" },
  { name: "vault", path: "/demo/vault" },
  { name: "finance", path: "/demo/finance" },
] as const;

export const VIEWPORTS = [
  { name: "320x640", width: 320, height: 640 },
  { name: "360x800 (Oppo Reno)", width: 360, height: 800 },
  { name: "390x844 (iPhone)", width: 390, height: 844 },
  { name: "412x915 (Pixel 9 Pro)", width: 412, height: 915 },
  { name: "1280x720 (Desktop)", width: 1280, height: 720 },
  { name: "1440x900 (Desktop)", width: 1440, height: 900 },
] as const;

const FREEZE_CSS = `
*, *::before, *::after {
  animation: none !important;
  transition: none !important;
  scroll-behavior: auto !important;
  caret-color: transparent !important;
}`;

const EMPTY_MAPLIBRE_STYLE = JSON.stringify({
  version: 8,
  sources: {},
  layers: [],
});

const STUB_OSRM_RESPONSE = JSON.stringify({
  code: "Ok",
  routes: [
    {
      geometry: {
        type: "LineString",
        coordinates: [
          [144.9631, -37.8136],
          [144.9702, -37.8147],
        ],
      },
      distance: 1200,
      duration: 180,
    },
  ],
});

const STUB_PHOTON_RESPONSE = JSON.stringify({
  type: "FeatureCollection",
  features: [],
});

const routedPages = new WeakSet<Page>();
const tileRoutedPages = new WeakSet<Page>();

/**
 * Intercepts external third-party map/routing/geocoding APIs so E2E tests are
 * deterministic and never hang on external rate limits or tile bursts.
 */
export async function stubExternalMapApis(
  page: Page,
  options: { stubTiles?: boolean } = {},
) {
  if (!routedPages.has(page)) {
    routedPages.add(page);
    await page.route("https://router.project-osrm.org/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: STUB_OSRM_RESPONSE,
      }),
    );
    await page.route("https://photon.komoot.io/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: STUB_PHOTON_RESPONSE,
      }),
    );
  }

  if (options.stubTiles && !tileRoutedPages.has(page)) {
    tileRoutedPages.add(page);
    await page.route("https://tiles.openfreemap.org/**", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: EMPTY_MAPLIBRE_STYLE,
      }),
    );
  }
}

/** Navigates, stubs external map APIs, waits for root content + fonts, and freezes CSS motion. */
export async function gotoStable(
  page: Page,
  path: string,
  options: { stubTiles?: boolean } = {},
) {
  await stubExternalMapApis(page, { stubTiles: options.stubTiles ?? true });
  await page.goto(path, { waitUntil: "domcontentloaded" });
  await page
    .locator("main, header, article, section")
    .first()
    .waitFor({ state: "visible", timeout: 10_000 })
    .catch(() => {});
  await page.addStyleTag({ content: FREEZE_CSS });
  await page.evaluate(() => document.fonts.ready);
}

/** Rendered text, excluding <option> lists (currency pickers legitimately list every code). */
export async function visibleText(page: Page): Promise<string> {
  return page.evaluate(() => {
    const clone = document.body.cloneNode(true) as HTMLElement;
    clone.querySelectorAll("option, script, style").forEach((n) => n.remove());
    // innerText needs layout; attach off-screen so CSS visibility rules apply.
    clone.style.cssText = "position:absolute;left:-99999px;top:0;width:1200px";
    document.body.appendChild(clone);
    const text = clone.innerText;
    clone.remove();
    return text;
  });
}
