import { expect, test } from "@playwright/test";
import { SAMPLE_ROUTES, VIEWPORTS, gotoStable } from "./helpers";

for (const vp of VIEWPORTS) {
  test.describe(`layout @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    for (const route of SAMPLE_ROUTES) {
      test(`${route.name}: no horizontal overflow`, async ({ page }) => {
        await gotoStable(page, route.path, { stubTiles: true });
        const m = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          innerWidth: window.innerWidth,
        }));
        expect(m.scrollWidth).toBeLessThanOrEqual(m.innerWidth + 1);
      });

      test(`${route.name}: no top-bar control collisions`, async ({ page }) => {
        await gotoStable(page, route.path, { stubTiles: true });
        const result = await page.evaluate(() => {
          const isVisible = (el: Element) => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return (
              r.width > 0 &&
              r.height > 0 &&
              s.visibility !== "hidden" &&
              s.display !== "none" &&
              Number(s.opacity) > 0
            );
          };
          const headers = Array.from(
            document.querySelectorAll<HTMLElement>(
              "header, .unified-ws-topbar, .unified-ws-topbar-inner, .unified-ws-tabbar",
            ),
          ).filter(isVisible);
          const seen = new Set<Element>();
          const controls: { el: Element; label: string; r: DOMRect }[] = [];
          for (const h of headers) {
            for (const el of Array.from(h.querySelectorAll("a, button"))) {
              if (seen.has(el) || !isVisible(el)) continue;
              // Skip controls nested inside another counted control.
              if (el.parentElement?.closest("a, button")) continue;
              seen.add(el);
              controls.push({
                el,
                label: (el.textContent ?? el.getAttribute("aria-label") ?? "").trim().slice(0, 24),
                r: el.getBoundingClientRect(),
              });
            }
          }
          const collisions: string[] = [];
          for (let i = 0; i < controls.length; i += 1) {
            for (let j = i + 1; j < controls.length; j += 1) {
              const a = controls[i].r;
              const b = controls[j].r;
              const ox = Math.min(a.right, b.right) - Math.max(a.left, b.left);
              const oy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
              if (ox > 1 && oy > 1) {
                collisions.push(
                  `"${controls[i].label}" x "${controls[j].label}" overlap ${ox.toFixed(1)}x${oy.toFixed(1)}px`,
                );
              }
            }
          }
          return { count: controls.length, collisions };
        });
        expect(result.count).toBeGreaterThan(0);
        expect(result.collisions).toEqual([]);
      });

      test(`${route.name}: selects and inputs are sane`, async ({ page }) => {
        await gotoStable(page, route.path, { stubTiles: true });
        const bad = await page.evaluate(() => {
          const out: string[] = [];
          const fields = document.querySelectorAll<HTMLElement>(
            "select, input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=file])",
          );
          for (const el of Array.from(fields)) {
            const s = getComputedStyle(el);
            if (s.display === "none" || s.visibility === "hidden") continue;
            if (el.closest(".honeypot-field") || el.getAttribute("tabindex") === "-1") continue; // anti-spam trap
            const r = el.getBoundingClientRect();
            if (r.width === 0 && r.height === 0) continue; // not rendered
            const id = `${el.tagName.toLowerCase()}[${el.getAttribute("aria-label") ?? el.getAttribute("name") ?? el.className}]`;
            if (r.width < 80 || r.height <= 0 || r.left < -1 || r.right > window.innerWidth + 1) {
              out.push(`${id} ${r.width.toFixed(0)}x${r.height.toFixed(0)} @${r.left.toFixed(0)}`);
            }
          }
          return out;
        });
        expect(bad).toEqual([]);
      });
    }
  });
}

for (const vp of VIEWPORTS.filter((v) => v.width >= 1280)) {
  test.describe(`above the fold @ ${vp.name}`, () => {
    test.use({ viewport: { width: vp.width, height: vp.height } });

    test("sample chapter gallery shows pills and hero photo above the fold", async ({ page }) => {
      await gotoStable(page, "/demo/chapter");
      const m = await page.evaluate((vh) => {
        const imgs = Array.from(document.querySelectorAll<HTMLImageElement>("main img, [class*=stage] img"))
          .map((img) => ({ img, r: img.getBoundingClientRect() }))
          .filter(({ r }) => r.width > 300 && r.height > 150);
        const hero = imgs.sort((a, b) => a.r.top - b.r.top)[0];
        const pills = document.querySelector<HTMLElement>(
          "[class*=subchapter-pill], [class*=subchapter-strip], [class*=sub-pill]",
        );
        const pr = pills?.getBoundingClientRect();
        return {
          vh,
          heroTop: hero?.r.top ?? null,
          heroVisible: hero ? Math.min(hero.r.bottom, vh) - Math.max(hero.r.top, 0) : 0,
          pillsTop: pr ? pr.top : null,
        };
      }, vp.height);
      expect(m.heroTop, "hero photo found").not.toBeNull();
      expect(m.heroTop!).toBeLessThan(m.vh * 0.5);
      expect(m.heroVisible).toBeGreaterThan(m.vh * 0.3);
      if (m.pillsTop !== null) expect(m.pillsTop).toBeLessThan(m.vh * 0.5);
    });
  });
}

test.describe("empty cover placeholder centering", () => {
  test("brand mark is horizontally centered in its container", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoStable(page, "/demo/plan", { stubTiles: true });
    const found = await page.evaluate(() => {
      const logos = Array.from(
        document.querySelectorAll<HTMLElement>(
          ".chapter-cover-placeholder-logo, .plan-card-cover-empty .brand-mark, [class*=cover-empty] .brand-mark",
        ),
      );
      return logos
        .map((el) => {
          const box = (el.closest(".chapter-cover-placeholder, .plan-card-cover-empty, [class*=cover-empty]") ??
            el.parentElement) as HTMLElement;
          const a = el.getBoundingClientRect();
          const b = box.getBoundingClientRect();
          return { w: a.width, dx: Math.abs(a.left + a.width / 2 - (b.left + b.width / 2)) };
        })
        .filter((x) => x.w > 0);
    });
    for (const f of found) expect(f.dx).toBeLessThanOrEqual(4);
  });
});
