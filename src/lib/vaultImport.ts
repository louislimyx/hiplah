import { jsonrepair } from "jsonrepair";
import { majorToMinor, normalizeCurrencyCode } from "@/lib/financeMath";
import {
  VAULT_CATEGORIES,
  VAULT_STATUSES,
  resolveSafeTimezone,
  type VaultBooking,
  type VaultBookingCategory,
  type VaultBookingDetails,
  type VaultBookingStatus,
} from "@/lib/vault-types";

export const MAX_VAULT_IMPORT_ROWS = 50;
export const MAX_VAULT_IMPORT_CHARS = 250_000;

export type VaultPromptContext = {
  vaultTitle?: string | null;
  country?: string | null;
  startDate?: string | null;
  endDate?: string | null;
};

export type ParsedVaultImportRow = {
  rowKey: string;
  category: VaultBookingCategory;
  status: VaultBookingStatus;
  title: string;
  provider: string | null;
  confirmation_code: string | null;
  start_at: string | null;
  end_at: string | null;
  timezone: string | null;
  end_timezone: string | null;
  all_day: boolean;
  location_name: string | null;
  address: string | null;
  local_address: string | null;
  map_url: string | null;
  free_cancel_until: string | null;
  amount_minor: number | null;
  currency: string | null;
  details_json: VaultBookingDetails;
  notes: string | null;
  isPossibleDuplicate: boolean;
  duplicateReason: string | null;
  duplicateBookingId: string | null;
  warning: string | null;
  selected: boolean;
};

export type VaultImportParseResult =
  | {
      ok: true;
      rows: ParsedVaultImportRow[];
      warnings: string[];
      truncatedCount: number;
      skippedCount: number;
    }
  | { ok: false; error: string };

const VAULT_JSON_SCHEMA = `{
  "bookings": [
    {
      "category": "flight | hotel | car_rental | train_ferry | tour | ticket | insurance | other",
      "title": "SQ638 Singapore to Tokyo Narita",
      "provider": "Singapore Airlines",
      "confirmation_code": "AB12CD",
      "status": "confirmed | pending | cancelled",
      "start_at": "2026-12-12T23:55:00+08:00",
      "end_at": "2026-12-13T08:00:00+09:00",
      "timezone": "Asia/Singapore",
      "end_timezone": "Asia/Tokyo",
      "all_day": false,
      "location_name": "Changi Airport Terminal 3",
      "address": "65 Airport Blvd, Singapore 819663",
      "local_address": "",
      "map_url": "",
      "free_cancel_until": "2026-12-10T23:59:00+09:00",
      "amount": 1240.00,
      "currency": "SGD",
      "details": {
        "flight_number": "SQ638",
        "departure_airport": "SIN",
        "arrival_airport": "NRT",
        "terminal": "T3",
        "seat": "42A",
        "baggage": "30 kg checked"
      },
      "notes": "Online check-in opens 48h before departure."
    }
  ]
}`;

function formatContextBlock(context: VaultPromptContext): string {
  const lines = [
    context.vaultTitle?.trim() ? `- Vault: ${context.vaultTitle.trim()}` : "",
    context.country?.trim() ? `- Destination country: ${context.country.trim()}` : "",
    context.startDate
      ? `- Dates: ${context.startDate}${context.endDate ? ` to ${context.endDate}` : ""}`
      : "",
  ].filter(Boolean);
  return lines.length > 0 ? `Context:\n${lines.join("\n")}\n\n` : "";
}

const SHARED_VAULT_PROMPT_RULES = `Field rules:
- category: Strictly one of "flight", "hotel", "car_rental", "train_ferry", "tour", "ticket", "insurance", "other".
- status: Strictly one of "confirmed", "pending", "cancelled".
- confirmation_code: Exact PNR, booking reference, or reservation ID (or null if none).
- start_at / end_at: ISO-8601 timestamp with UTC offset (e.g. "2026-12-12T15:00:00+09:00"). If date-only, set "all_day": true and use "YYYY-MM-DDT00:00:00Z".
- timezone: IANA timezone for start_at (e.g. "Asia/Singapore", "Asia/Tokyo").
- end_timezone: IANA timezone for end_at if different from timezone (especially flights crossing timezones), otherwise null.
- local_address: For hotels or venues in non-Latin destinations (Japan, Korea, China, Thailand, Taiwan, etc.), include the local-script address whenever visible so the traveler can show it to a taxi driver. Otherwise "".
- map_url: Leave as "" (do not invent or guess Google Maps links; hiplah builds search links from address).
- free_cancel_until: ISO-8601 timestamp with offset if a free-cancellation deadline is shown; otherwise null.
- amount & currency: Positive total price number and 3-letter ISO 4217 currency code if shown; otherwise null.
- details: Short key-value object of useful secondary details (flight_number, terminal, seat, baggage, room_type, check_in_instructions, pickup_location, policy_number, emergency_phone, etc.).
- notes: Short helpful instructions. Use plain hyphens (-), never em dashes.
- Return at most ${MAX_VAULT_IMPORT_ROWS} bookings.`;

export function buildVaultScreenshotsPrompt(
  context: VaultPromptContext = {},
): string {
  return `Extract every travel, hotel, transport, ticket, or insurance booking from the attached confirmation screenshots or PDFs.

Return ONLY raw valid JSON matching this exact structure (no markdown explanation, no commentary):
${VAULT_JSON_SCHEMA}

${formatContextBlock(context)}${SHARED_VAULT_PROMPT_RULES}`;
}

export function buildVaultEmailsPrompt(
  context: VaultPromptContext = {},
): string {
  return `Extract every booking from the pasted confirmation emails, booking messages, or reservation notes below.

Return ONLY raw valid JSON matching this exact structure (no markdown explanation, no commentary):
${VAULT_JSON_SCHEMA}

${formatContextBlock(context)}${SHARED_VAULT_PROMPT_RULES}`;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function cleanText(value: unknown, maxLen: number): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLen) : null;
}

function normalizeCategory(value: unknown): VaultBookingCategory {
  if (typeof value !== "string") return "other";
  const lower = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
  if ((VAULT_CATEGORIES as readonly string[]).includes(lower)) {
    return lower as VaultBookingCategory;
  }
  if (lower.includes("flight") || lower.includes("air")) return "flight";
  if (lower.includes("hotel") || lower.includes("stay") || lower.includes("airbnb") || lower.includes("resort")) return "hotel";
  if (lower.includes("car") || lower.includes("rental") || lower.includes("auto")) return "car_rental";
  if (lower.includes("train") || lower.includes("rail") || lower.includes("ferry") || lower.includes("shinkansen")) return "train_ferry";
  if (lower.includes("tour") || lower.includes("activity") || lower.includes("excursion")) return "tour";
  if (lower.includes("ticket") || lower.includes("pass") || lower.includes("museum") || lower.includes("attraction")) return "ticket";
  if (lower.includes("insur")) return "insurance";
  return "other";
}

function normalizeStatus(value: unknown): VaultBookingStatus {
  if (typeof value !== "string") return "confirmed";
  const lower = value.trim().toLowerCase();
  if ((VAULT_STATUSES as readonly string[]).includes(lower)) {
    return lower as VaultBookingStatus;
  }
  if (lower.includes("cancel")) return "cancelled";
  if (lower.includes("pend") || lower.includes("hold")) return "pending";
  return "confirmed";
}

function normalizeIso(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Support bare YYYY-MM-DD by converting to UTC midnight
  const candidate = /^\d{4}-\d{2}-\d{2}$/.test(trimmed)
    ? `${trimmed}T00:00:00Z`
    : trimmed;
  const date = new Date(candidate);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

function normalizeSafeUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.toString().slice(0, 1000);
  } catch {
    return null;
  }
}

function normalizeTimezone(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim().slice(0, 80);
  const safe = resolveSafeTimezone(trimmed);
  return safe === "UTC" && trimmed.toUpperCase() !== "UTC" ? null : safe;
}

function normalizeDetails(value: unknown): VaultBookingDetails {
  if (!isRecord(value)) return {};
  const out: VaultBookingDetails = {};
  for (const [k, v] of Object.entries(value).slice(0, 24)) {
    const key = k.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 48);
    if (!key) continue;
    if (typeof v === "string" && v.trim()) {
      out[key] = v.trim().slice(0, 400);
    } else if (typeof v === "number" && Number.isFinite(v)) {
      out[key] = String(v);
    } else if (typeof v === "boolean") {
      out[key] = v ? "Yes" : "No";
    }
  }
  return out;
}

function normalizeCodeKey(code: string | null): string | null {
  if (!code) return null;
  const cleaned = code.replace(/[^a-z0-9]/gi, "").toUpperCase();
  return cleaned.length >= 4 ? cleaned : null;
}

function datePrefix(iso: string | null): string {
  return iso ? iso.slice(0, 10) : "";
}

export function parseVaultImportText(
  rawText: string,
  existingBookings: Array<
    Pick<
      VaultBooking,
      "id" | "category" | "title" | "confirmation_code" | "start_at"
    >
  > = [],
): VaultImportParseResult {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { ok: false, error: "Paste the AI JSON reply first." };
  }
  if (rawText.length > MAX_VAULT_IMPORT_CHARS) {
    return {
      ok: false,
      error: "This reply is too large. Keep the import under 250,000 characters.",
    };
  }

  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const firstBrace = rawText.indexOf("{");
  const lastBrace = rawText.lastIndexOf("}");
  const firstBracket = rawText.indexOf("[");
  const lastBracket = rawText.lastIndexOf("]");

  let candidate = rawText;
  if (fenced?.[1]) {
    candidate = fenced[1];
  } else if (firstBrace >= 0 && lastBrace >= firstBrace && (firstBracket < 0 || firstBrace < firstBracket)) {
    candidate = rawText.slice(firstBrace, lastBrace + 1);
  } else if (firstBracket >= 0 && lastBracket >= firstBracket) {
    candidate = rawText.slice(firstBracket, lastBracket + 1);
  }

  let parsedValue: unknown;
  try {
    parsedValue = JSON.parse(jsonrepair(candidate));
  } catch {
    return {
      ok: false,
      error:
        "Could not read valid booking JSON. Ask your AI to return only the JSON block and try again.",
    };
  }

  const rawList = Array.isArray(parsedValue)
    ? parsedValue
    : isRecord(parsedValue) && Array.isArray(parsedValue.bookings)
      ? parsedValue.bookings
      : null;

  if (!rawList) {
    return {
      ok: false,
      error: 'The JSON must include a "bookings" list.',
    };
  }

  const warnings: string[] = [];
  let truncatedCount = 0;
  let skippedCount = 0;

  if (rawList.length > MAX_VAULT_IMPORT_ROWS) {
    truncatedCount = rawList.length - MAX_VAULT_IMPORT_ROWS;
    warnings.push(
      `Only the first ${MAX_VAULT_IMPORT_ROWS} of ${rawList.length} bookings were loaded.`,
    );
  }

  const existingByCode = new Map<string, string>();
  const existingBySignature = new Map<string, string>();
  for (const b of existingBookings) {
    const codeKey = normalizeCodeKey(b.confirmation_code);
    if (codeKey && !existingByCode.has(codeKey)) {
      existingByCode.set(codeKey, b.id);
    }
    const sig = `${b.category}|${datePrefix(b.start_at)}|${b.title.trim().toLowerCase()}`;
    if (!existingBySignature.has(sig)) {
      existingBySignature.set(sig, b.id);
    }
  }
  const batchCodes = new Set<string>();
  const batchSignatures = new Set<string>();

  const rows: ParsedVaultImportRow[] = [];

  for (const [index, rawItem] of rawList.slice(0, MAX_VAULT_IMPORT_ROWS).entries()) {
    if (!isRecord(rawItem)) {
      skippedCount += 1;
      continue;
    }

    const title = cleanText(rawItem.title, 180);
    if (!title) {
      skippedCount += 1;
      continue;
    }

    const category = normalizeCategory(rawItem.category);
    const status = normalizeStatus(rawItem.status);
    const confirmationCode = cleanText(rawItem.confirmation_code, 80);
    const startAt = normalizeIso(rawItem.start_at);
    const endAt = normalizeIso(rawItem.end_at);
    const timezone = normalizeTimezone(rawItem.timezone);
    const endTimezone = normalizeTimezone(rawItem.end_timezone);
    const allDay =
      typeof rawItem.all_day === "boolean"
        ? rawItem.all_day
        : typeof rawItem.start_at === "string" && /^\d{4}-\d{2}-\d{2}$/.test(rawItem.start_at.trim());

    const currency = normalizeCurrencyCode(rawItem.currency);
    let amountMinor: number | null = null;
    if (typeof rawItem.amount === "number" && Number.isFinite(rawItem.amount) && rawItem.amount >= 0) {
      amountMinor = majorToMinor(rawItem.amount, currency ?? "USD");
    } else if (typeof rawItem.amount === "string" && rawItem.amount.trim()) {
      const parsedNum = Number(rawItem.amount.replace(/[^0-9.]/g, ""));
      if (Number.isFinite(parsedNum) && parsedNum >= 0) {
        amountMinor = majorToMinor(parsedNum, currency ?? "USD");
      }
    }

    const codeKey = normalizeCodeKey(confirmationCode);
    const signature = `${category}|${datePrefix(startAt)}|${title.toLowerCase()}`;
    let isPossibleDuplicate = false;
    let duplicateReason: string | null = null;
    let duplicateBookingId: string | null = null;

    if (codeKey && existingByCode.has(codeKey)) {
      isPossibleDuplicate = true;
      duplicateReason = `A booking with PNR ${confirmationCode} already exists`;
      duplicateBookingId = existingByCode.get(codeKey) ?? null;
    } else if (existingBySignature.has(signature)) {
      isPossibleDuplicate = true;
      duplicateReason = "Matches an existing booking in this Vault";
      duplicateBookingId = existingBySignature.get(signature) ?? null;
    } else if (codeKey && batchCodes.has(codeKey)) {
      isPossibleDuplicate = true;
      duplicateReason = `Duplicate confirmation ${confirmationCode} in this batch`;
    } else if (batchSignatures.has(signature)) {
      isPossibleDuplicate = true;
      duplicateReason = "Duplicate booking in this batch";
    }

    if (codeKey) batchCodes.add(codeKey);
    batchSignatures.add(signature);

    const rowWarning =
      !startAt ? "No start date/time detected (will appear under Unscheduled)." : null;

    rows.push({
      rowKey: `vault-import-${index}-${Date.now()}`,
      category,
      status,
      title,
      provider: cleanText(rawItem.provider, 120),
      confirmation_code: confirmationCode,
      start_at: startAt,
      end_at: endAt,
      timezone,
      end_timezone: endTimezone,
      all_day: allDay,
      location_name: cleanText(rawItem.location_name, 160),
      address: cleanText(rawItem.address, 300),
      local_address: cleanText(rawItem.local_address, 300),
      map_url: normalizeSafeUrl(rawItem.map_url),
      free_cancel_until: normalizeIso(rawItem.free_cancel_until),
      amount_minor: amountMinor,
      currency: amountMinor !== null ? currency ?? "USD" : currency,
      details_json: normalizeDetails(rawItem.details ?? rawItem.details_json),
      notes: cleanText(rawItem.notes, 2000),
      isPossibleDuplicate,
      duplicateReason,
      duplicateBookingId,
      warning: rowWarning,
      selected: !isPossibleDuplicate,
    });
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error: "No valid bookings were found in the pasted JSON.",
    };
  }

  if (skippedCount > 0) {
    warnings.push(
      `${skippedCount} empty or invalid ${skippedCount === 1 ? "row was" : "rows were"} skipped.`,
    );
  }

  return {
    ok: true,
    rows,
    warnings,
    truncatedCount,
    skippedCount,
  };
}
