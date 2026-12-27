import { createHmac, timingSafeEqual } from "node:crypto";
import type { VaultBookingCategory } from "@/lib/vault-types";

export const MAX_EMAIL_TEXT_CHARS = 100_000;
export const MAX_EMAIL_HTML_CHARS = 250_000;
const SVIX_REPLAY_WINDOW_SECONDS = 300; // 5 minutes

export function verifyResendWebhookSignature(params: {
  rawBody: string;
  svixId: string | null;
  svixTimestamp: string | null;
  svixSignature: string | null;
  secret: string;
  nowMs?: number;
}): { ok: true } | { ok: false; reason: string } {
  const {
    rawBody,
    svixId,
    svixTimestamp,
    svixSignature,
    secret,
    nowMs = Date.now(),
  } = params;

  if (!svixId || !svixTimestamp || !svixSignature) {
    return { ok: false, reason: "Missing Svix signature headers." };
  }

  const tsNum = Number(svixTimestamp);
  if (!Number.isFinite(tsNum) || tsNum <= 0) {
    return { ok: false, reason: "Invalid Svix timestamp." };
  }

  const nowSec = Math.floor(nowMs / 1000);
  if (Math.abs(nowSec - tsNum) > SVIX_REPLAY_WINDOW_SECONDS) {
    return { ok: false, reason: "Webhook timestamp outside replay window." };
  }

  const keyBytes = secret.startsWith("whsec_")
    ? Buffer.from(secret.slice("whsec_".length), "base64")
    : Buffer.from(secret, "utf8");

  if (keyBytes.length === 0) {
    return { ok: false, reason: "Invalid webhook secret." };
  }

  const signedPayload = `${svixId}.${svixTimestamp}.${rawBody}`;
  const expectedSig = createHmac("sha256", keyBytes)
    .update(signedPayload, "utf8")
    .digest("base64");
  const expectedBuf = Buffer.from(expectedSig, "utf8");

  const candidates = svixSignature
    .split(/\s+/)
    .map((part) => part.trim())
    .filter(Boolean);

  for (const candidate of candidates) {
    const commaIdx = candidate.indexOf(",");
    if (commaIdx <= 0) continue;
    const version = candidate.slice(0, commaIdx);
    const sig = candidate.slice(commaIdx + 1);
    if (version !== "v1" || !sig) continue;
    const sigBuf = Buffer.from(sig, "utf8");
    if (sigBuf.length === expectedBuf.length && timingSafeEqual(sigBuf, expectedBuf)) {
      return { ok: true };
    }
  }

  return { ok: false, reason: "Invalid webhook signature." };
}

export function extractVaultInboundTokens(recipients: string[]): string[] {
  const tokens = new Set<string>();

  for (const raw of recipients) {
    if (typeof raw !== "string") continue;
    const bracketMatch = raw.match(/<([^>]+)>/);
    const email = (bracketMatch ? bracketMatch[1] : raw).trim().toLowerCase();
    const atIndex = email.indexOf("@");
    if (atIndex <= 0) continue;

    const localPart = email.slice(0, atIndex).trim();
    if (!localPart) continue;

    // Support vault+<token>@..., vault-<token>@..., or bare <token>@...
    const stripped = localPart
      .replace(/^vault[+-]/i, "")
      .trim()
      .toLowerCase();

    if (/^[a-z0-9_-]{8,64}$/.test(stripped)) {
      tokens.add(stripped);
    }
  }

  return Array.from(tokens);
}

function decodeBasicHtmlEntities(text: string): string {
  return text
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_m, num) => {
      const code = Number(num);
      return Number.isFinite(code) && code >= 32 && code <= 126
        ? String.fromCharCode(code)
        : " ";
    });
}

export function sanitizeInboundEmailHtml(
  rawHtml: string,
  savedCidFilenames?: Map<string, string>,
): string {
  if (!rawHtml || typeof rawHtml !== "string") return "";

  let html = rawHtml;

  // 1. Remove dangerous paired blocks entirely
  const dangerousBlockTags = [
    "script",
    "iframe",
    "object",
    "embed",
    "applet",
    "form",
    "noscript",
    "svg",
    "math",
    "template",
  ];
  for (const tag of dangerousBlockTags) {
    const pairedRe = new RegExp(
      `<${tag}\\b[^>]*>[\\s\\S]*?<\\/${tag}\\s*>`,
      "gi",
    );
    html = html.replace(pairedRe, "");
    const selfClosingRe = new RegExp(`<${tag}\\b[^>]*\\/?>`, "gi");
    html = html.replace(selfClosingRe, "");
  }

  // 2. Remove dangerous void / document-altering tags
  html = html.replace(/<(?:base|link|meta)\b[^>]*\/?>/gi, "");

  // 3. Sanitize <style> blocks against legacy CSS expressions / @import / javascript: URLs
  html = html.replace(/<style\b[^>]*>([\s\S]*?)<\/style\s*>/gi, (_m, css) => {
    const safeCss = String(css)
      .replace(/@import\b[^;]*;?/gi, "")
      .replace(/expression\s*\([^)]*\)/gi, "")
      .replace(/url\s*\(\s*['"]?\s*(?:javascript|vbscript):[^)]*\)/gi, "none");
    return `<style>${safeCss}</style>`;
  });

  // 4. Strip all inline event handlers (onclick=, onerror=, onload=, etc.)
  html = html.replace(
    /\s+on[a-z0-9_-]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi,
    "",
  );

  // 5. Neutralize javascript:, vbscript:, and data:text/html URLs
  html = html.replace(
    /(\b(?:href|src|action|formaction|xlink:href)\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (_m, prefix: string, dq?: string, sq?: string, bare?: string) => {
      const value = (dq ?? sq ?? bare ?? "").trim();
      const normalized = value.replace(/[\u0000-\u0020]+/g, "").toLowerCase();

      if (
        normalized.startsWith("javascript:") ||
        normalized.startsWith("vbscript:") ||
        normalized.startsWith("data:text/html") ||
        normalized.startsWith("data:image/svg")
      ) {
        return `${prefix}"#"`;
      }

      if (normalized.startsWith("cid:")) {
        const cidKey = value
          .slice(4)
          .replace(/^<|>$/g, "")
          .trim()
          .toLowerCase();
        const savedName = savedCidFilenames?.get(cidKey);
        const altLabel = savedName
          ? `Saved in Ticket / QR (${savedName})`
          : "Inline image saved in Vault attachments";
        return `${prefix}"" data-vault-cid="${cidKey.replace(/"/g, "")}" alt="${altLabel.replace(/"/g, "")}"`;
      }

      return `${prefix}"${value.replace(/"/g, "&quot;")}"`;
    },
  );

  // 5b. Strip blocked remote <img> tags (http://, https://, //) so strict srcDoc CSP
  //     (img-src data: blob:) never renders ugly broken-image placeholders or alt="spacing".
  //     Preserves inline data:/blob: images (QR codes, barcodes) and data-vault-cid markers.
  html = html.replace(/<img\b[^>]*>/gi, (imgTag) => {
    if (/\bdata-vault-cid\s*=/i.test(imgTag)) return imgTag;
    const srcMatch = imgTag.match(
      /\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i,
    );
    if (!srcMatch) return "";
    const rawSrc = (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3] ?? "")
      .replace(/[\u0000-\u0020]+/g, "")
      .toLowerCase();
    if (rawSrc.startsWith("data:") || rawSrc.startsWith("blob:")) {
      if (
        rawSrc.startsWith("data:image/svg") ||
        rawSrc.startsWith("data:text/html")
      ) {
        return "";
      }
      return imgTag;
    }
    return "";
  });

  // 6. Strip inline style javascript:/expression() values
  html = html.replace(
    /\bstyle\s*=\s*(?:"([^"]*)"|'([^']*)')/gi,
    (_m, dq?: string, sq?: string) => {
      const val = (dq ?? sq ?? "")
        .replace(/expression\s*\([^)]*\)/gi, "")
        .replace(/url\s*\(\s*['"]?\s*(?:javascript|vbscript):[^)]*\)/gi, "none");
      return `style="${val.replace(/"/g, "&quot;")}"`;
    },
  );

  if (html.length > MAX_EMAIL_HTML_CHARS) {
    html = `${html.slice(0, MAX_EMAIL_HTML_CHARS)}\n<!-- truncated -->`;
  }

  return html.trim();
}

export function extractCleanEmailText(
  rawText: string | null | undefined,
  rawHtml: string | null | undefined,
): string {
  const textCandidate = typeof rawText === "string" ? rawText.trim() : "";
  if (textCandidate.length > 0) {
    return textCandidate
      .replace(/\r\n/g, "\n")
      .replace(/\n{4,}/g, "\n\n\n")
      .slice(0, MAX_EMAIL_TEXT_CHARS);
  }

  if (typeof rawHtml !== "string" || !rawHtml.trim()) {
    return "";
  }

  const stripped = rawHtml
    .replace(/<head\b[^>]*>[\s\S]*?<\/head\s*>/gi, "")
    .replace(/<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, "")
    .replace(/<style\b[^>]*>[\s\S]*?<\/style\s*>/gi, "")
    .replace(/<(?:br|\/p|\/div|\/tr|\/li|\/h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]+>/g, " ");

  return decodeBasicHtmlEntities(stripped)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, MAX_EMAIL_TEXT_CHARS);
}

export function deriveBookingTitleFromSubject(
  subject: string | null | undefined,
): string {
  if (typeof subject !== "string") return "Forwarded confirmation";
  let cleaned = subject.trim();
  // Strip leading Fwd:/FW:/Re:/[External] chains
  for (let i = 0; i < 4; i += 1) {
    const next = cleaned
      .replace(/^(?:fwd?|re)\s*:\s*/i, "")
      .replace(/^\[external\]\s*/i, "")
      .trim();
    if (next === cleaned) break;
    cleaned = next;
  }
  cleaned = cleaned.replace(/\s+/g, " ").trim().slice(0, 160);
  return cleaned || "Forwarded confirmation";
}

export function inferVaultCategoryFromEmail(
  subject: string,
  textBody: string,
): VaultBookingCategory {
  const sample = `${subject}\n${textBody.slice(0, 2500)}`.toLowerCase();

  if (
    /\b(flight|boarding pass|e-ticket|eticket|airlines?|airways|departure gate|check-in online|airline)\b/.test(
      sample,
    )
  ) {
    return "flight";
  }
  if (
    /\b(hotel|check-in|check-out|airbnb|agoda|booking\.com|ryokan|resort|hostel|accommodation|room type)\b/.test(
      sample,
    )
  ) {
    return "hotel";
  }
  if (
    /\b(car rental|rental car|campervan|hertz|avis|sixt|europcar|budget rent|enterprise rent|pick-up location)\b/.test(
      sample,
    )
  ) {
    return "car_rental";
  }
  if (
    /\b(train|rail|shinkansen|eurostar|jr west|jr east|ferry|haruka|amtrak|thalys)\b/.test(
      sample,
    )
  ) {
    return "train_ferry";
  }
  if (
    /\b(travel insurance|policy number|chubb|allianz|travel shield|coverage|insured)\b/.test(
      sample,
    )
  ) {
    return "insurance";
  }
  if (/\b(guided tour|day tour|excursion|viator|getyourguide)\b/.test(sample)) {
    return "tour";
  }
  if (/\b(klook|admission|entry ticket|qr ticket|museum|theme park)\b/.test(sample)) {
    return "ticket";
  }

  return "other";
}

const PNR_STOPWORDS = new Set([
  "NUMBER",
  "STATUS",
  "FLIGHT",
  "HOTELS",
  "BOOKING",
  "TICKET",
  "CONFIRM",
  "CONFIRMED",
  "PENDING",
  "ONLINE",
  "EMAILS",
  "TRAVEL",
  "PASSES",
  "RECEIPT",
  "INVOICE",
  "SUMMARY",
  "DETAILS",
]);

const FLIGHT_PREFIX_STOPWORDS = new Set([
  "AM",
  "PM",
  "ID",
  "NO",
  "ON",
  "AT",
  "IN",
  "TO",
  "BY",
  "OR",
  "OF",
  "US",
  "UK",
  "SG",
  "MY",
  "JP",
  "KR",
  "AU",
  "EU",
  "HK",
  "TW",
]);

/**
 * Lightweight zero-cost regex extraction for forwarded confirmation emails so
 * pending bookings land half-filled (PNR + flight number) even before review.
 */
export function extractInboundBookingHints(
  subject: string,
  textBody: string,
): { confirmationCode: string | null; flightNumber: string | null } {
  const sample = `${subject}\n${textBody.slice(0, 6000)}`;

  let confirmationCode: string | null = null;
  const labeledPnrRe =
    /(?:booking\s*(?:ref(?:erence)?|code|id|number|#)|confirmation\s*(?:code|number|ref(?:erence)?|#)|record\s*locator|pnr|reservation\s*(?:code|number|id|#))\s*[:#-]?\s*([A-Z0-9]{5,12})\b/gi;
  for (const match of sample.matchAll(labeledPnrRe)) {
    const candidate = (match[1] ?? "").trim().toUpperCase();
    if (!candidate || PNR_STOPWORDS.has(candidate)) continue;
    // Require at least one digit (or exact 6-char airline PNR with letters+digits)
    if (/\d/.test(candidate)) {
      confirmationCode = candidate;
      break;
    }
  }

  // Fallback: subject-only 6-char alphanumeric PNR containing both letters & digits (e.g. "5X2Z4P")
  if (!confirmationCode) {
    const subjectPnrMatch = subject.match(/\b(?=[A-Z0-9]{6}\b)(?=[A-Z0-9]*[A-Z])(?=[A-Z0-9]*\d)[A-Z0-9]{6}\b/);
    if (subjectPnrMatch && !PNR_STOPWORDS.has(subjectPnrMatch[0])) {
      confirmationCode = subjectPnrMatch[0];
    }
  }

  let flightNumber: string | null = null;
  const flightRe = /\b([A-Z]{2})\s?(\d{2,4})\b/g;
  for (const match of sample.matchAll(flightRe)) {
    const airline = match[1];
    const num = match[2];
    if (!airline || !num) continue;
    if (FLIGHT_PREFIX_STOPWORDS.has(airline)) continue;
    if (num.length === 4 && (num.startsWith("19") || num.startsWith("20"))) {
      continue;
    }
    flightNumber = `${airline} ${num}`;
    break;
  }

  return { confirmationCode, flightNumber };
}
