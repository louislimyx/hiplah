import { expect, test } from "@playwright/test";
import { VIEWPORTS, gotoStable } from "./helpers";

test.describe("hiplah Plan interactive vector maps", () => {
  test("sample plan renders bright overview map that unmounts on collapse, plus per-day map with numbered pins and Google Maps links", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoStable(page, "/demo/plan", { stubTiles: true });

    // Overview map mounts inside Overview panel BELOW the overview table with bright theme default
    const overviewMap = page.locator(".plan-map-card-overview");
    await expect(overviewMap).toBeVisible({ timeout: 15_000 });
    await expect(overviewMap).toHaveAttribute("data-map-theme", "bright");

    const layoutOrder = await page.evaluate(() => {
      const overviewTable = document.querySelector(".plan-logistics-table")?.getBoundingClientRect();
      const overviewMapBox = document.querySelector(".plan-map-card-overview")?.getBoundingClientRect();
      const daySchedule = document.querySelector(".plan-schedule")?.getBoundingClientRect();
      const dayMapBox = document.querySelector(".plan-map-card-day")?.getBoundingClientRect();
      return {
        overviewBelowTable:
          Boolean(overviewTable && overviewMapBox) &&
          overviewMapBox!.top >= overviewTable!.bottom - 2,
        dayBelowSchedule:
          Boolean(daySchedule && dayMapBox) &&
          dayMapBox!.top >= daySchedule!.bottom - 2,
      };
    });
    expect(layoutOrder.overviewBelowTable).toBe(true);
    expect(layoutOrder.dayBelowSchedule).toBe(true);

    // Collapsing Trip Overview unmounts the overview map cleanly
    const overviewToggle = page.locator(".plan-option-c-overview-toggle");
    await overviewToggle.click();
    await expect(overviewMap).toHaveCount(0);

    // Expanding brings it back
    await overviewToggle.click();
    await expect(overviewMap).toBeVisible({ timeout: 15_000 });

    // Per-day map mounts with bright theme, Google Maps directions URL, and Bright|Dark toggle
    const dayMap = page.locator(".plan-map-card-day");
    await expect(dayMap).toBeVisible({ timeout: 15_000 });
    await expect(dayMap).toHaveAttribute("data-map-theme", "bright");

    // No floating MapLibre overlay attribution pill; muted editorial footer renders below canvas
    await expect(page.locator(".maplibregl-ctrl-attrib")).toHaveCount(0);
    await expect(overviewMap.locator(".plan-map-attribution")).toContainText(
      "OpenFreeMap",
    );
    await expect(dayMap.locator(".plan-map-attribution")).toContainText(
      "OpenStreetMap",
    );

    const navLink = dayMap.getByRole("link", {
      name: /Navigate Day in Google Maps/i,
    });
    await expect(navLink).toBeVisible();
    const href = await navLink.getAttribute("href");
    expect(href).toContain("https://www.google.com/maps/dir/?api=1");

    // Bright | Dark toggle switches cleanly
    await dayMap.getByRole("button", { name: "Dark" }).click();
    await expect(dayMap).toHaveAttribute("data-map-theme", "dark");
    await dayMap.getByRole("button", { name: "Bright" }).click();
    await expect(dayMap).toHaveAttribute("data-map-theme", "bright");

    // Stop rows include numbered index and Pin focus button
    const pinButtons = page.locator(".plan-schedule-pin-btn");
    expect(await pinButtons.count()).toBeGreaterThanOrEqual(3);
    await pinButtons.first().click();

    // Hiding the day map unmounts it cleanly
    const dayMapToggle = page.locator(".plan-day-map-toggle");
    await dayMapToggle.click();
    await expect(dayMap).toHaveCount(0);
  });

  test("sample plan maps maximize to full viewport, lock body scroll, and restore via Close or Escape", async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStable(page, "/demo/plan", { stubTiles: true });

    const dayMap = page.locator(".plan-map-card-day");
    await expect(dayMap).toBeVisible({ timeout: 15_000 });
    await expect(dayMap).toHaveAttribute("data-maximized", "false");

    // Maximize Day Map
    await dayMap.locator(".plan-map-maximize-btn").click();
    await expect(dayMap).toHaveAttribute("data-maximized", "true");

    const maxMetrics = await page.evaluate(() => {
      const card = document.querySelector(".plan-map-card-day");
      const canvas = card?.querySelector("canvas");
      const r = card?.getBoundingClientRect();
      const cr = canvas?.getBoundingClientRect();
      return {
        bodyOverflow: document.body.style.overflow,
        cardW: Math.round(r?.width ?? 0),
        cardH: Math.round(r?.height ?? 0),
        canvasH: Math.round(cr?.height ?? 0),
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        scrollW: document.documentElement.scrollWidth,
      };
    });
    expect(maxMetrics.bodyOverflow).toBe("hidden");
    expect(maxMetrics.cardW).toBeGreaterThanOrEqual(maxMetrics.innerW - 1);
    expect(maxMetrics.cardH).toBeGreaterThanOrEqual(maxMetrics.innerH - 1);
    expect(maxMetrics.canvasH).toBeGreaterThan(500);
    expect(maxMetrics.scrollW).toBeLessThanOrEqual(maxMetrics.innerW + 1);

    // Close via Close button
    await dayMap.getByRole("button", { name: "Exit full-screen map" }).click();
    await expect(dayMap).toHaveAttribute("data-maximized", "false");
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("");

    // Maximize Overview Map and close via Escape key
    const overviewMap = page.locator(".plan-map-card-overview");
    await overviewMap.locator(".plan-map-maximize-btn").click();
    await expect(overviewMap).toHaveAttribute("data-maximized", "true");
    await page.keyboard.press("Escape");
    await expect(overviewMap).toHaveAttribute("data-maximized", "false");
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("");

    // Desktop (>= 768px): centered modal with dimmed backdrop, larger than inline, closes on backdrop click
    await page.setViewportSize({ width: 1280, height: 800 });
    const inlineHeight = await dayMap.evaluate(
      (el) => el.getBoundingClientRect().height,
    );
    await dayMap.locator(".plan-map-maximize-btn").click();
    await expect(dayMap).toHaveAttribute("data-maximized", "true");

    const desktopModal = await page.evaluate(() => {
      const card = document.querySelector(".plan-map-card-day");
      const r = card?.getBoundingClientRect();
      const z = card ? Number(getComputedStyle(card).zIndex) : 0;
      return {
        left: r?.left ?? 0,
        right: r?.right ?? 0,
        top: r?.top ?? 0,
        height: r?.height ?? 0,
        width: r?.width ?? 0,
        innerW: window.innerWidth,
        innerH: window.innerHeight,
        zIndex: z,
      };
    });
    expect(desktopModal.height).toBeGreaterThan(inlineHeight + 120);
    expect(desktopModal.width).toBeLessThan(desktopModal.innerW - 40);
    expect(desktopModal.left).toBeGreaterThan(20);
    expect(desktopModal.top).toBeGreaterThan(20);
    expect(desktopModal.zIndex).toBeGreaterThanOrEqual(1300);

    // Clicking dimmed backdrop outside centered modal closes it
    await page.mouse.click(10, 10);
    await expect(dayMap).toHaveAttribute("data-maximized", "false");
    expect(await page.evaluate(() => document.body.style.overflow)).toBe("");
  });

  for (const vp of VIEWPORTS.filter((v) => v.width <= 1280)) {
    test(`sample plan maps have zero horizontal overflow @ ${vp.name}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await gotoStable(page, "/demo/plan", { stubTiles: true });
      await expect(page.locator(".plan-map-card-day")).toBeVisible({
        timeout: 15_000,
      });

      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
      }));
      expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth + 1);
    });
  }
});
