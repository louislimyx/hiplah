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

/** Navigates, waits for hydration + fonts, and freezes all CSS motion. */
export async function gotoStable(page: Page, path: string) {
  await page.goto(path, { waitUntil: "load" });
  await page.addStyleTag({ content: FREEZE_CSS });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForLoadState("networkidle", { timeout: 3_000 }).catch(() => {});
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
