import { expect, test } from "@playwright/test";
import { gotoStable, visibleText } from "./helpers";

const COPY_ROUTES = ["/", "/demo/chapter", "/demo/plan", "/demo/vault", "/demo/finance"];
const JAPAN_STRINGS = ["Tokyo", "Kyoto", "Shibuya", "Shinkansen", "JPY", "¥"];

test.describe("sample story integrity", () => {
  test("landing page renders its hero and has no Japan leftovers", async ({ page }) => {
    await gotoStable(page, "/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Plan the moments");
    const text = await visibleText(page);
    for (const s of JAPAN_STRINGS) expect(text, `leftover "${s}"`).not.toContain(s);
  });

  for (const path of ["/demo/chapter", "/demo/chapter?view=book", "/demo/plan", "/demo/vault", "/demo/finance"]) {
    test(`${path}: sample story has no Japan leftovers`, async ({ page }) => {
      await gotoStable(page, path);
      const text = await visibleText(page);
      for (const s of JAPAN_STRINGS) expect(text, `leftover "${s}"`).not.toContain(s);
    });
  }

  test("sample chapter is the Melbourne story", async ({ page }) => {
    await gotoStable(page, "/demo/chapter");
    expect(await visibleText(page)).toMatch(/Melbourne/);
  });
});

test.describe("UI copy rules", () => {
  for (const path of COPY_ROUTES) {
    test(`${path}: zero em-dashes and no "Ledger"`, async ({ page }) => {
      await gotoStable(page, path);
      const text = await visibleText(page);
      expect(text).not.toContain("—");
      expect(text).not.toMatch(/ledger/i);
    });
  }
});

test.describe("gallery vs book links", () => {
  test("?view=book renders Book Mode on first paint", async ({ page }) => {
    await page.goto("/demo/chapter?view=book", { waitUntil: "domcontentloaded" });
    // Server HTML must already select Book; never start in Gallery.
    const book = page.getByRole("tab", { name: "Book", exact: true });
    const gallery = page.getByRole("tab", { name: "Gallery", exact: true });
    await expect(book).toHaveAttribute("aria-selected", "true");
    await expect(gallery).toHaveAttribute("aria-selected", "false");
    await expect(page).toHaveURL(/view=book/);
  });

  test("toggling Gallery and Book updates the URL cleanly", async ({ page }) => {
    await gotoStable(page, "/demo/chapter");
    const book = page.getByRole("tab", { name: "Book", exact: true });
    const gallery = page.getByRole("tab", { name: "Gallery", exact: true });
    await expect(gallery).toHaveAttribute("aria-selected", "true");
    await book.click();
    await expect(book).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/\/demo\/chapter\?view=book$/);
    await gallery.click();
    await expect(gallery).toHaveAttribute("aria-selected", "true");
    await expect(page).toHaveURL(/\/demo\/chapter$/);
  });
});

test.describe("vault email viewer (sample)", () => {
  test("renders a sandboxed iframe with zoom and maximize", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await gotoStable(page, "/demo/vault");
    const trigger = page.getByRole("button", { name: "View email" }).first();
    await expect(trigger).toBeVisible();
    await trigger.click();

    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const iframe = dialog.locator("iframe.vault-email-iframe");
    await expect(iframe).toHaveAttribute("sandbox", "");
    await expect(iframe).toHaveAttribute("referrerpolicy", "no-referrer");

    const zoomIn = dialog.getByRole("button", { name: "Zoom in" }).first();
    const zoomOut = dialog.getByRole("button", { name: "Zoom out" }).first();
    const fit = dialog.getByRole("button", { name: /fit to width or 100%/i }).first();
    await expect(fit).toContainText(/Fit|100%/);
    await zoomIn.click();
    await expect(fit).not.toContainText("Fit");
    await zoomOut.click();
    await fit.click();

    const headerBefore = await dialog.locator("header, .vault-email-header").first().boundingBox();
    await dialog.getByRole("button", { name: "Maximize email viewer" }).click();
    await expect(dialog.getByRole("button", { name: "Restore email viewer" })).toBeVisible();
    const headerAfter = await dialog.locator("header, .vault-email-header").first().boundingBox();
    if (headerBefore && headerAfter) {
      expect(headerAfter.height).toBeLessThanOrEqual(headerBefore.height);
    }
    await dialog.getByRole("button", { name: "Restore email viewer" }).click();
    await dialog.getByRole("button", { name: /^Close/ }).first().click();
    await expect(dialog).toBeHidden();
  });
});

test.describe("sample privacy boundary", () => {
  for (const path of ["/demo/chapter", "/demo/plan", "/demo/vault", "/demo/finance"]) {
    test(`${path}: no owner mutation controls or real secrets`, async ({ page }) => {
      await gotoStable(page, path);
      const buttons = await page
        .locator("button:visible, a:visible")
        .evaluateAll((els) => els.map((e) => (e.textContent ?? "").trim()));
      for (const label of buttons) {
        expect(label).not.toMatch(/^delete\b/i);
        expect(label).not.toMatch(/regenerate (address|email)/i);
      }
      const html = await page.content();
      expect(html).not.toMatch(/[A-Za-z0-9._%+-]+@(gmail|yahoo|hotmail|outlook|icloud)\.com/i);
      expect(html).not.toMatch(/service_role|SUPABASE_SERVICE|R2_SECRET|pin_hash|pin_salt/i);
      // Sample payloads may only ever carry the obviously fake demo tokens.
      for (const m of html.matchAll(/share_token\\?"\s*:\s*\\?"([^"\\]+)/g)) {
        expect(m[1]).toMatch(/^demo-/);
      }
      expect(html).not.toMatch(/vault\+[a-z0-9_-]{8,64}@/i);
    });
  }
});

test.describe("security headers", () => {
  for (const path of ["/", "/trip/nonexistent-check", "/plan/nonexistent-check"]) {
    test(`${path}: baseline headers match next.config.ts`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      const h = res.headers();
      expect(h["x-content-type-options"]).toBe("nosniff");
      expect(h["x-frame-options"]).toBe("DENY");
      expect(h["permissions-policy"]).toContain("camera=()");
      expect(h["content-security-policy-report-only"]).toContain("frame-ancestors 'none'");
      const expected = path === "/" ? "strict-origin-when-cross-origin" : "no-referrer";
      expect(h["referrer-policy"]).toContain(expected);
    });
  }
});
