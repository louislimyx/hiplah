import { jsonrepair } from "jsonrepair";
import {
  convertMinorAmount,
  deriveCrossRate,
  majorToMinor,
  normalizeCurrencyCode,
} from "@/lib/financeMath";

export const MAX_FINANCE_IMPORT_ROWS = 100;
export const MAX_FINANCE_IMPORT_CHARS = 250_000;

export const IMPORTABLE_CATEGORIES = [
  "Food",
  "Stay",
  "Transport",
  "Activities",
  "Shopping",
  "General",
] as const;

export type ImportableCategory = (typeof IMPORTABLE_CATEGORIES)[number];

export type FxRateSource =
  | "statement"
  | "base"
  | "tracker"
  | "live"
  | "manual"
  | "missing";

export type FinancePromptContext = {
  baseCurrency?: string;
  members?: string[];
};

export type ParsedFinanceImportRow = {
  rowKey: string;
  date: string | null;
  title: string;
  category: ImportableCategory;
  amountMajor: number;
  amountMinor: number;
  currency: string;
  currencyValid: boolean;
  billedAmountMajor: number | null;
  billedAmountMinor: number | null;
  billedCurrency: string | null;
  fxRate: number | null;
  fxRateSource: FxRateSource;
  baseAmountMinor: number | null;
  paidByNameRaw: string | null;
  paidByMemberId: string | null;
  splitAmongNamesRaw: string[] | null;
  splitMemberIds: string[] | null;
  planDayId: string | null;
  notes: string;
  isPossibleDuplicate: boolean;
  duplicateReason: string | null;
  warning: string | null;
  selected: boolean;
};

export type FinanceImportParseContext = {
  baseCurrency: string;
  customRates: Record<string, number>;
  liveRatesFromUsd?: Record<string, number> | null;
  members: Array<{ id: string; name: string }>;
  planDays?: Array<{
    id: string;
    day_number: number;
    plan_date: string | null;
    title: string;
  }>;
  existingEntries?: Array<{
    expense_date: string | null;
    currency: string;
    amount_minor: number;
    entry_type?: string;
  }>;
};

export type FinanceImportParseResult =
  | {
      ok: true;
      rows: ParsedFinanceImportRow[];
      warnings: string[];
      truncatedCount: number;
      skippedCount: number;
    }
  | { ok: false; error: string };

const JSON_SCHEMA_EXAMPLE = `{
  "entries": [
    {
      "date": "YYYY-MM-DD or null",
      "title": "Clean merchant or expense name",
      "category": "Food | Stay | Transport | Activities | Shopping | General",
      "amount": 48.50,
      "currency": "JPY",
      "billed_amount": 0.45,
      "billed_currency": "SGD",
      "paid_by": null,
      "split_among": null,
      "notes": ""
    }
  ]
}`;

export function buildFinanceScreenshotsPrompt(
  context: FinancePromptContext = {},
): string {
  const baseCurrency =
    normalizeCurrencyCode(context.baseCurrency) ?? "USD";
  const members = (context.members ?? [])
    .map((m) => m.trim())
    .filter(Boolean);
  const memberLine =
    members.length > 0
      ? `- Known members: ${members.join(", ")}. Set "paid_by" or "split_among" ONLY if explicitly mentioned; otherwise set them to null.`
      : `- Leave "paid_by" and "split_among" as null unless explicitly stated.`;

  return `Extract every real spending expense from the attached bank, card, YouTrip, Wise, Revolut, or receipt screenshots/statements.

Return ONLY raw valid JSON matching this exact structure (no markdown explanation, no commentary):
${JSON_SCHEMA_EXAMPLE}

Context:
- Tracker base currency: ${baseCurrency}
${memberLine}

Field rules:
- date: "YYYY-MM-DD" if visible, otherwise null.
- title: Clean, human-readable merchant name. Strip bank prefixes like "POS DEBIT", "VISA", "MASTERCARD", "CARD PURCHASE", and random reference codes.
- category: Strictly one of "Food", "Stay", "Transport", "Activities", "Shopping", "General".
- amount: Positive number in the original transaction currency. Never output negative numbers.
- currency: 3-letter ISO 4217 code (default to "${baseCurrency}" if the currency is omitted).
- billed_amount and billed_currency: Include ONLY if the screenshot explicitly shows the converted settled charge in another currency (for example, JPY spent and ${baseCurrency} billed). Otherwise omit or set to null.
- notes: Short useful detail if relevant, otherwise "". Use plain hyphens, not em dashes.

Filtering rules:
- SKIP wallet top-ups, credit card bill payments, internal transfers between own accounts, FX currency exchanges, declined transactions, and pending duplicates.
- If a row is a refund or uncertain, skip it or flag it in "notes" (never output a negative amount).
- Return at most ${MAX_FINANCE_IMPORT_ROWS} entries.`;
}

export function buildFinanceNotesPrompt(
  context: FinancePromptContext = {},
): string {
  const baseCurrency =
    normalizeCurrencyCode(context.baseCurrency) ?? "USD";
  const members = (context.members ?? [])
    .map((m) => m.trim())
    .filter(Boolean);
  const memberLine =
    members.length > 0
      ? `- Known members: ${members.join(", ")}. Match "paid_by" and "split_among" to these exact names when mentioned in the text; leave as null when unspecified.`
      : `- If payer or split participants are mentioned, include their names in "paid_by" and "split_among"; otherwise leave as null.`;

  return `Convert the expense notes, chat messages (WhatsApp/Telegram), or spreadsheet/CSV list below into clean structured expenses.

Return ONLY raw valid JSON matching this exact structure (no markdown explanation, no commentary):
${JSON_SCHEMA_EXAMPLE}

Context:
- Tracker base currency: ${baseCurrency}
${memberLine}

Field rules:
- date: "YYYY-MM-DD" if mentioned, otherwise null.
- title: Short, clean human-readable expense title.
- category: Strictly one of "Food", "Stay", "Transport", "Activities", "Shopping", "General".
- amount: Positive number in the transaction currency. Never output negative numbers.
- currency: 3-letter ISO 4217 code (default to "${baseCurrency}" if omitted).
- billed_amount and billed_currency: Include ONLY if a converted settled charge is explicitly stated; otherwise null.
- paid_by: Exact member name string or null.
- split_among: Array of member name strings (e.g. ["Tom", "Jake"]) or null when split is unspecified.
- notes: Short helpful context if relevant, otherwise "". Use plain hyphens, not em dashes.

Filtering rules:
- SKIP wallet top-ups, internal transfers, card bill payments, and non-expense chat lines.
- Return at most ${MAX_FINANCE_IMPORT_ROWS} entries.`;
}

export function resolveImportedRowFx(params: {
  currency: string;
  currencyValid: boolean;
  amountMajor: number;
  amountMinor: number;
  billedAmountMajor: number | null;
  billedCurrency: string | null;
  baseCurrency: string;
  customRates: Record<string, number>;
  liveRatesFromUsd?: Record<string, number> | null;
}): {
  fxRate: number | null;
  fxRateSource: FxRateSource;
  baseAmountMinor: number | null;
} {
  const {
    currency,
    currencyValid,
    amountMajor,
    amountMinor,
    billedAmountMajor,
    billedCurrency,
    baseCurrency,
    customRates,
    liveRatesFromUsd,
  } = params;

  if (!currencyValid || amountMinor <= 0 || amountMajor <= 0) {
    return { fxRate: null, fxRateSource: "missing", baseAmountMinor: null };
  }

  const base = baseCurrency.toUpperCase();
  const curr = currency.toUpperCase();

  // Tier 1: Statement settled rate (highest priority)
  if (
    billedAmountMajor !== null &&
    billedAmountMajor > 0 &&
    billedCurrency === base &&
    curr !== base
  ) {
    const derivedRate =
      Math.round((billedAmountMajor / amountMajor) * 1e8) / 1e8;
    const baseAmountMinor = majorToMinor(billedAmountMajor, base);
    if (derivedRate > 0 && Number.isFinite(derivedRate)) {
      return {
        fxRate: derivedRate,
        fxRateSource: "statement",
        baseAmountMinor,
      };
    }
  }

  // Tier 2: Same currency as tracker base
  if (curr === base) {
    return {
      fxRate: 1,
      fxRateSource: "base",
      baseAmountMinor: amountMinor,
    };
  }

  // Tier 3: Tracker custom rate
  const trackerRate = customRates[curr];
  if (typeof trackerRate === "number" && Number.isFinite(trackerRate) && trackerRate > 0) {
    const rounded = Math.round(trackerRate * 1e8) / 1e8;
    return {
      fxRate: rounded,
      fxRateSource: "tracker",
      baseAmountMinor: convertMinorAmount(amountMinor, curr, base, rounded),
    };
  }

  // Tier 4: Live cached cross-rate
  if (liveRatesFromUsd) {
    const cross = deriveCrossRate(liveRatesFromUsd, curr, base);
    if (cross !== null && Number.isFinite(cross) && cross > 0) {
      const rounded = Math.round(cross * 1e8) / 1e8;
      return {
        fxRate: rounded,
        fxRateSource: "live",
        baseAmountMinor: convertMinorAmount(amountMinor, curr, base, rounded),
      };
    }
  }

  // Tier 5: Unavailable (requires manual rate before import)
  return { fxRate: null, fxRateSource: "missing", baseAmountMinor: null };
}

export function parseFinanceImportJson(
  rawText: string,
  context: FinanceImportParseContext,
): FinanceImportParseResult {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { ok: false, error: "Paste the AI JSON reply first." };
  }
  if (rawText.length > MAX_FINANCE_IMPORT_CHARS) {
    return {
      ok: false,
      error: `This reply is too large. Keep the import under ${MAX_FINANCE_IMPORT_CHARS.toLocaleString("en-US")} characters.`,
    };
  }

  const candidate = extractJsonCandidate(rawText);
  let parsedValue: unknown;
  try {
    parsedValue = JSON.parse(jsonrepair(candidate));
  } catch {
    return {
      ok: false,
      error:
        "Could not parse a valid JSON expense list. Ask your AI to return only raw JSON and try again.",
    };
  }

  const rawEntries = extractEntriesArray(parsedValue);
  if (!rawEntries) {
    return {
      ok: false,
      error:
        'The JSON must contain an "entries" list (or a top-level array of expenses).',
    };
  }

  if (rawEntries.length === 0) {
    return {
      ok: false,
      error: "The JSON contains 0 expense entries.",
    };
  }

  const warnings: string[] = [];
  const truncatedCount = Math.max(0, rawEntries.length - MAX_FINANCE_IMPORT_ROWS);
  if (truncatedCount > 0) {
    warnings.push(
      `Only the first ${MAX_FINANCE_IMPORT_ROWS} of ${rawEntries.length} entries were loaded.`,
    );
  }

  const baseCurrency =
    normalizeCurrencyCode(context.baseCurrency) ?? "USD";

  const planDayByDate = new Map<string, string>();
  for (const day of context.planDays ?? []) {
    if (day.plan_date && !planDayByDate.has(day.plan_date)) {
      planDayByDate.set(day.plan_date, day.id);
    }
  }

  const existingKeys = new Set<string>();
  for (const entry of context.existingEntries ?? []) {
    if (entry.entry_type === "settlement") continue;
    existingKeys.add(
      buildDuplicateKey(
        entry.expense_date,
        entry.currency.toUpperCase(),
        entry.amount_minor,
      ),
    );
  }

  const seenInBatch = new Set<string>();
  const rows: ParsedFinanceImportRow[] = [];
  let skippedCount = 0;

  for (const [index, rawItem] of rawEntries
    .slice(0, MAX_FINANCE_IMPORT_ROWS)
    .entries()) {
    if (!isRecord(rawItem)) {
      skippedCount += 1;
      continue;
    }

    const title = cleanText(
      rawItem.title ?? rawItem.merchant ?? rawItem.description ?? rawItem.name,
      120,
    );
    const amountMajor = parsePositiveNumber(rawItem.amount ?? rawItem.total);

    if (!title || amountMajor === null) {
      skippedCount += 1;
      continue;
    }

    const rawCurrencyText = cleanText(rawItem.currency, 10).toUpperCase();
    const normalizedCurrency = rawCurrencyText
      ? normalizeCurrencyCode(rawCurrencyText)
      : baseCurrency;
    const currencyValid = Boolean(normalizedCurrency);
    const currency = normalizedCurrency ?? (rawCurrencyText || baseCurrency);

    const amountMinor = currencyValid
      ? majorToMinor(amountMajor, currency)
      : Math.round(amountMajor * 100);

    if (amountMinor <= 0) {
      skippedCount += 1;
      continue;
    }

    const rawBilledAmount = parsePositiveNumber(
      rawItem.billed_amount ?? rawItem.billedAmount ?? rawItem.settled_amount,
    );
    const rawBilledCurrency = cleanText(
      rawItem.billed_currency ??
        rawItem.billedCurrency ??
        rawItem.settled_currency,
      10,
    ).toUpperCase();
    const billedCurrency = rawBilledCurrency
      ? normalizeCurrencyCode(rawBilledCurrency)
      : rawBilledAmount !== null
        ? baseCurrency
        : null;
    const billedAmountMajor =
      rawBilledAmount !== null && billedCurrency ? rawBilledAmount : null;
    const billedAmountMinor =
      billedAmountMajor !== null && billedCurrency
        ? majorToMinor(billedAmountMajor, billedCurrency)
        : null;

    const fx = resolveImportedRowFx({
      currency,
      currencyValid,
      amountMajor,
      amountMinor,
      billedAmountMajor,
      billedCurrency,
      baseCurrency,
      customRates: context.customRates,
      liveRatesFromUsd: context.liveRatesFromUsd,
    });

    const date = normalizeImportDate(
      rawItem.date ?? rawItem.expense_date ?? rawItem.transaction_date,
    );
    const category = normalizeImportCategory(rawItem.category);
    const notes = cleanText(rawItem.notes ?? rawItem.note, 500);

    const paidByNameRaw = cleanText(
      rawItem.paid_by ?? rawItem.paidBy ?? rawItem.payer,
      80,
    ) || null;
    const paidByMemberId = paidByNameRaw
      ? matchMemberId(paidByNameRaw, context.members)
      : null;

    const splitAmongNamesRaw = normalizeStringArray(
      rawItem.split_among ?? rawItem.splitAmong ?? rawItem.split_with,
    );
    const matchedSplitIds = splitAmongNamesRaw
      ? Array.from(
          new Set(
            splitAmongNamesRaw
              .map((name) => matchMemberId(name, context.members))
              .filter((id): id is string => Boolean(id)),
          ),
        )
      : [];
    const splitMemberIds =
      matchedSplitIds.length > 0 ? matchedSplitIds : null;

    const planDayId = date ? (planDayByDate.get(date) ?? null) : null;

    const dupKey = buildDuplicateKey(date, currency, amountMinor);
    let isPossibleDuplicate = false;
    let duplicateReason: string | null = null;
    if (existingKeys.has(dupKey)) {
      isPossibleDuplicate = true;
      duplicateReason = "Matches existing entry";
    } else if (seenInBatch.has(dupKey)) {
      isPossibleDuplicate = true;
      duplicateReason = "Duplicate in batch";
    }
    seenInBatch.add(dupKey);

    let warning: string | null = null;
    if (!currencyValid) {
      warning = `Unsupported currency "${currency}". Select a supported currency before importing.`;
    } else if (fx.fxRate === null) {
      warning = `Rate for ${currency} to ${baseCurrency} unavailable. Enter a rate to import.`;
    }

    const selected =
      currencyValid && fx.fxRate !== null && !isPossibleDuplicate;

    rows.push({
      rowKey: `row-${index}-${Date.now()}`,
      date,
      title,
      category,
      amountMajor,
      amountMinor,
      currency,
      currencyValid,
      billedAmountMajor,
      billedAmountMinor,
      billedCurrency,
      fxRate: fx.fxRate,
      fxRateSource: fx.fxRateSource,
      baseAmountMinor: fx.baseAmountMinor,
      paidByNameRaw,
      paidByMemberId,
      splitAmongNamesRaw,
      splitMemberIds,
      planDayId,
      notes,
      isPossibleDuplicate,
      duplicateReason,
      warning,
      selected,
    });
  }

  if (rows.length === 0) {
    return {
      ok: false,
      error:
        "No valid expenses were found. Each item needs a title and a positive amount.",
    };
  }

  if (skippedCount > 0) {
    warnings.push(
      `${skippedCount} incomplete or non-positive ${
        skippedCount === 1 ? "row was" : "rows were"
      } skipped.`,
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

function buildDuplicateKey(
  date: string | null,
  currency: string,
  amountMinor: number,
): string {
  return `${date ?? ""}|${currency}|${amountMinor}`;
}

function extractJsonCandidate(rawText: string): string {
  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced?.[1]) return fenced[1];

  const firstObj = rawText.indexOf("{");
  const lastObj = rawText.lastIndexOf("}");
  const firstArr = rawText.indexOf("[");
  const lastArr = rawText.lastIndexOf("]");

  if (
    firstArr >= 0 &&
    lastArr > firstArr &&
    (firstObj < 0 || firstArr < firstObj)
  ) {
    return rawText.slice(firstArr, lastArr + 1);
  }
  if (firstObj >= 0 && lastObj >= firstObj) {
    return rawText.slice(firstObj, lastObj + 1);
  }
  return rawText;
}

function extractEntriesArray(value: unknown): unknown[] | null {
  if (Array.isArray(value)) return value;
  if (!isRecord(value)) return null;
  if (Array.isArray(value.entries)) return value.entries;
  if (Array.isArray(value.expenses)) return value.expenses;
  if (Array.isArray(value.items)) return value.items;
  if (Array.isArray(value.transactions)) return value.transactions;
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\s+/g, " ").trim().slice(0, max);
}

export function parsePositiveNumber(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value > 0 ? value : null;
  }
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Reject explicit negative amounts (e.g. refunds "-45.00" or "(45.00)")
  if (/^[-−(]/.test(trimmed)) return null;
  // Strip currency codes, symbols, spaces, and thousands commas
  const cleaned = trimmed
    .replace(/[A-Za-z$€£¥₫฿₩₹₱₸с\s]/g, "")
    .replace(/,/g, "");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const parsed = Number(cleaned);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

const MONTH_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  feb: 2,
  february: 2,
  mar: 3,
  march: 3,
  apr: 4,
  april: 4,
  may: 5,
  jun: 6,
  june: 6,
  jul: 7,
  july: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
};

function formatValidYmd(year: number, month: number, day: number): string | null {
  if (year < 1990 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
    return null;
  }
  const iso = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const date = new Date(`${iso}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === iso
    ? iso
    : null;
}

export function normalizeImportDate(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const raw = value.trim();
  if (!raw) return null;

  // YYYY-MM-DD or YYYY/MM/DD (also accepts ISO timestamp prefix)
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:$|T|\s)/);
  if (isoMatch) {
    return formatValidYmd(
      Number(isoMatch[1]),
      Number(isoMatch[2]),
      Number(isoMatch[3]),
    );
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})$/);
  if (dmyMatch) {
    const a = Number(dmyMatch[1]);
    const b = Number(dmyMatch[2]);
    let year = Number(dmyMatch[3]);
    if (year < 100) year += 2000;
    // Prefer DD/MM/YYYY; if month > 12 and day <= 12, swap
    if (b <= 12) {
      const asDmy = formatValidYmd(year, b, a);
      if (asDmy) return asDmy;
    }
    if (a <= 12) {
      const asMdy = formatValidYmd(year, a, b);
      if (asMdy) return asMdy;
    }
    return null;
  }

  // DD MMM YYYY (e.g. "12 Apr 2026" or "12-Apr-2026")
  const dMonYMatch = raw.match(
    /^(\d{1,2})[\s-]+([A-Za-z]{3,9}),?[\s-]+(\d{2,4})$/,
  );
  if (dMonYMatch) {
    const month = MONTH_MAP[dMonYMatch[2].toLowerCase()];
    if (month) {
      let year = Number(dMonYMatch[3]);
      if (year < 100) year += 2000;
      return formatValidYmd(year, month, Number(dMonYMatch[1]));
    }
  }

  // MMM DD, YYYY (e.g. "Apr 12, 2026")
  const monDYMatch = raw.match(
    /^([A-Za-z]{3,9})[\s-]+(\d{1,2}),?[\s-]+(\d{2,4})$/,
  );
  if (monDYMatch) {
    const month = MONTH_MAP[monDYMatch[1].toLowerCase()];
    if (month) {
      let year = Number(monDYMatch[3]);
      if (year < 100) year += 2000;
      return formatValidYmd(year, month, Number(monDYMatch[2]));
    }
  }

  return null;
}

export function normalizeImportCategory(value: unknown): ImportableCategory {
  if (typeof value !== "string") return "General";
  const lower = value.trim().toLowerCase();
  if (!lower) return "General";

  for (const cat of IMPORTABLE_CATEGORIES) {
    if (cat.toLowerCase() === lower) return cat;
  }

  if (
    /(food|dining|restaurant|cafe|coffee|drink|bar|meal|breakfast|lunch|dinner|grocer|snack|bakery)/.test(
      lower,
    )
  ) {
    return "Food";
  }
  if (/(stay|hotel|hostel|lodg|airbnb|resort|villa|accommodat|room)/.test(lower)) {
    return "Stay";
  }
  if (
    /(transport|transit|taxi|grab|uber|train|flight|airline|bus|metro|subway|ferry|car|rental|fuel|petrol|gas|parking|toll)/.test(
      lower,
    )
  ) {
    return "Transport";
  }
  if (
    /(activit|ticket|museum|tour|attraction|entry|park|spa|concert|show|entertainment|excursion)/.test(
      lower,
    )
  ) {
    return "Activities";
  }
  if (/(shop|retail|store|mall|souvenir|cloth|gift|market|duty)/.test(lower)) {
    return "Shopping";
  }
  return "General";
}

function normalizeStringArray(value: unknown): string[] | null {
  if (Array.isArray(value)) {
    const list = value
      .map((item) => cleanText(item, 80))
      .filter(Boolean);
    return list.length > 0 ? list : null;
  }
  if (typeof value === "string" && value.trim()) {
    const list = value
      .split(/[,;&]/)
      .map((item) => item.trim().slice(0, 80))
      .filter(Boolean);
    return list.length > 0 ? list : null;
  }
  return null;
}

function matchMemberId(
  rawName: string,
  members: Array<{ id: string; name: string }>,
): string | null {
  const needle = rawName.trim().toLocaleLowerCase();
  if (!needle) return null;

  // Exact case-insensitive match
  const exact = members.find(
    (m) => m.name.trim().toLocaleLowerCase() === needle,
  );
  if (exact) return exact.id;

  // Prefix / first-name match (only if unambiguous)
  const prefixMatches = members.filter((m) => {
    const candidate = m.name.trim().toLocaleLowerCase();
    const firstWord = candidate.split(/\s+/)[0] ?? candidate;
    return firstWord === needle || candidate.startsWith(needle);
  });
  if (prefixMatches.length === 1) {
    return prefixMatches[0].id;
  }

  return null;
}
