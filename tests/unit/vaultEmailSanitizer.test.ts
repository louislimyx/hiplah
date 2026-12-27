import { describe, expect, it } from "vitest";
import {
  extractVaultInboundTokens,
  sanitizeInboundEmailHtml as clean,
} from "@/lib/vaultEmailSanitizer";

describe("sanitizeInboundEmailHtml: dangerous markup", () => {
  it("strips script blocks, including nested/malformed variants", () => {
    expect(clean("<p>a</p><script>alert(1)</script><p>b</p>")).not.toMatch(/script|alert/i);
    expect(clean("<SCRIPT\n>alert(1)</SCRIPT >")).not.toMatch(/alert/i);
    expect(clean("<scr<script>ipt>alert(1)</script>")).not.toMatch(/<script/i);
    expect(clean("<script src=//evil.test/x.js>")).not.toMatch(/script/i);
  });

  it("strips iframe, object, embed, form and svg", () => {
    const out = clean(
      '<iframe src="https://evil.test"></iframe><object data="x"></object><embed src="x"><form action="/x"><input></form><svg onload="x()"></svg>',
    );
    expect(out).not.toMatch(/<(iframe|object|embed|form|svg)/i);
  });

  it("strips inline on* handlers in all quoting styles", () => {
    const out = clean(
      `<a onclick="x()">1</a><b onmouseover='x()'>2</b><i onerror=x()>3</i><p ONLOAD = "x()">4</p>`,
    );
    expect(out).not.toMatch(/\bon[a-z]+\s*=/i);
    expect(out).toContain("1</a>");
  });

  it("neutralizes javascript:, vbscript: and data:text/html URLs", () => {
    for (const url of [
      "javascript:alert(1)",
      "JaVaScRiPt:alert(1)",
      " java\tscript:alert(1)",
      "vbscript:x",
      "data:text/html;base64,PHNjcmlwdD4=",
    ]) {
      const out = clean(`<a href="${url}">x</a>`);
      expect(out).toContain('href="#"');
      expect(out).not.toMatch(/javascript|vbscript|text\/html/i);
    }
  });

  it("removes base/link/meta and dangerous CSS", () => {
    const out = clean(
      `<base href="//evil.test"><meta http-equiv="refresh" content="0"><link rel="stylesheet" href="x"><style>@import url(x); a{width:expression(alert(1))}</style>`,
    );
    expect(out).not.toMatch(/<base|<meta|<link|@import|expression\(/i);
  });
});

describe("sanitizeInboundEmailHtml: images", () => {
  it("drops remote http, https and protocol-relative images", () => {
    for (const src of ["http://t.test/p.gif", "https://t.test/p.gif", "//t.test/p.gif"]) {
      expect(clean(`<p>hi</p><img src="${src}" alt="spacing">`)).toBe("<p>hi</p>");
    }
    expect(clean("<img alt=spacing>")).toBe("");
  });

  it("preserves inline data:image and blob: images (QR codes, barcodes)", () => {
    const png = `<img src="data:image/png;base64,iVBORw0KGgo=" width="120">`;
    const blob = `<img src="blob:https://x.test/abc-123">`;
    expect(clean(png)).toBe(png);
    expect(clean(blob)).toBe(blob);
  });

  it("drops svg and html data URLs on images", () => {
    expect(clean(`<img src="data:image/svg+xml;base64,AAA">`)).toBe("");
    expect(clean(`<img src="data:text/html,<b>x</b>">`)).toBe("");
  });

  it("keeps cid images as markers with a safe alt", () => {
    const out = clean(`<img src="cid:Logo@x">`, new Map([["logo@x", "qr.png"]]));
    expect(out).toContain('data-vault-cid="logo@x"');
    expect(out).toContain("Saved in Ticket / QR (qr.png)");
  });
});

describe("sanitizeInboundEmailHtml: preservation", () => {
  it("keeps clean table markup and inline styles", () => {
    const html = `<table style="width:100%;border-collapse:collapse"><tr><td style="padding:8px;color:#333">Gate A</td></tr></table>`;
    expect(clean(html)).toBe(html);
  });

  it("strips javascript: urls inside inline styles", () => {
    const out = clean(`<div style="background:url(javascript:alert(1));color:red">x</div>`);
    expect(out).not.toMatch(/javascript/i);
    expect(out).toContain("color:red");
  });

  it("returns empty string for empty or non-string input", () => {
    expect(clean("")).toBe("");
    expect(clean(undefined as unknown as string)).toBe("");
  });

  it("truncates oversized HTML", () => {
    expect(clean("<p>x</p>".repeat(60_000)).endsWith("<!-- truncated -->")).toBe(true);
  });
});

describe("extractVaultInboundTokens", () => {
  it("extracts tokens from plus, dash and bare forms", () => {
    expect(
      extractVaultInboundTokens([
        "Vault <vault+abcd1234@in.hiplah.com>",
        "vault-wxyz9876@in.hiplah.com",
        "short@x.com",
      ]).sort(),
    ).toEqual(["abcd1234", "wxyz9876"]);
  });
});
