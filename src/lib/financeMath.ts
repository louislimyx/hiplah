export type CurrencyInfo = {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
};

export const SUPPORTED_CURRENCIES: readonly CurrencyInfo[] = [
  { code: "USD", name: "US Dollar", symbol: "$", decimals: 2 },
  { code: "SGD", name: "Singapore Dollar", symbol: "S$", decimals: 2 },
  { code: "MYR", name: "Malaysian Ringgit", symbol: "RM", decimals: 2 },
  { code: "AUD", name: "Australian Dollar", symbol: "A$", decimals: 2 },
  { code: "JPY", name: "Japanese Yen", symbol: "¥", decimals: 0 },
  { code: "CNY", name: "Chinese Yuan", symbol: "¥", decimals: 2 },
  { code: "VND", name: "Vietnamese Dong", symbol: "₫", decimals: 0 },
  { code: "THB", name: "Thai Baht", symbol: "฿", decimals: 2 },
  { code: "IDR", name: "Indonesian Rupiah", symbol: "Rp", decimals: 0 },
  { code: "KRW", name: "South Korean Won", symbol: "₩", decimals: 0 },
  { code: "TWD", name: "New Taiwan Dollar", symbol: "NT$", decimals: 2 },
  { code: "HKD", name: "Hong Kong Dollar", symbol: "HK$", decimals: 2 },
  { code: "EUR", name: "Euro", symbol: "€", decimals: 2 },
  { code: "GBP", name: "British Pound", symbol: "£", decimals: 2 },
  { code: "NZD", name: "New Zealand Dollar", symbol: "NZ$", decimals: 2 },
  { code: "CAD", name: "Canadian Dollar", symbol: "C$", decimals: 2 },
  { code: "CHF", name: "Swiss Franc", symbol: "CHF", decimals: 2 },
  { code: "INR", name: "Indian Rupee", symbol: "₹", decimals: 2 },
  { code: "PHP", name: "Philippine Peso", symbol: "₱", decimals: 2 },
  { code: "KZT", name: "Kazakhstani Tenge", symbol: "₸", decimals: 2 },
  { code: "KGS", name: "Kyrgyzstani Som", symbol: "с", decimals: 2 },
] as const;

export const EXPENSE_CATEGORIES = [
  "Food",
  "Stay",
  "Transport",
  "Activities",
  "Shopping",
  "General",
  "Settlement",
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

const CURRENCY_MAP = new Map<string, CurrencyInfo>(
  SUPPORTED_CURRENCIES.map((item) => [item.code, item]),
);

export function isSupportedCurrency(code: string): boolean {
  return CURRENCY_MAP.has(code.toUpperCase());
}

export function normalizeCurrencyCode(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().toUpperCase();
  if (!/^[A-Z]{3}$/.test(trimmed)) return null;
  return CURRENCY_MAP.has(trimmed) ? trimmed : null;
}

export function getCurrencyInfo(code: string): CurrencyInfo {
  const normalized = code.toUpperCase();
  return (
    CURRENCY_MAP.get(normalized) ?? {
      code: normalized,
      name: normalized,
      symbol: normalized,
      decimals: 2,
    }
  );
}

export function getCurrencyDecimals(code: string): number {
  return getCurrencyInfo(code).decimals;
}

export function majorToMinor(amountMajor: number, currency: string): number {
  const decimals = getCurrencyDecimals(currency);
  const factor = 10 ** decimals;
  return Math.round(amountMajor * factor);
}

export function minorToMajor(amountMinor: number, currency: string): number {
  const decimals = getCurrencyDecimals(currency);
  const factor = 10 ** decimals;
  return amountMinor / factor;
}

export function formatMinorAmount(
  amountMinor: number,
  currency: string,
  options?: { signed?: boolean; omitCode?: boolean },
): string {
  const info = getCurrencyInfo(currency);
  const isNegative = amountMinor < 0;
  const absMajor = minorToMajor(Math.abs(amountMinor), info.code);
  const formattedNumber = absMajor.toLocaleString("en-US", {
    minimumFractionDigits: info.decimals,
    maximumFractionDigits: info.decimals,
  });
  const sign = isNegative ? "-" : options?.signed && amountMinor > 0 ? "+" : "";
  if (options?.omitCode) {
    return `${sign}${formattedNumber}`;
  }
  return `${sign}${info.code} ${formattedNumber}`;
}

export function formatMajorNumber(amountMajor: number, currency: string): string {
  const info = getCurrencyInfo(currency);
  return amountMajor.toLocaleString("en-US", {
    minimumFractionDigits: info.decimals,
    maximumFractionDigits: info.decimals,
  });
}

export function convertMinorAmount(
  amountMinor: number,
  fromCurrency: string,
  toCurrency: string,
  fxRate: number,
): number {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to && fxRate === 1) return amountMinor;
  const fromMajor = minorToMajor(amountMinor, from);
  const toMajor = fromMajor * fxRate;
  return majorToMinor(toMajor, to);
}

/**
 * Derive cross-rate from a USD-based rates map (`1 USD = rates[X] X`).
 * Returns `1 unit of fromCurrency = rate units of toCurrency`.
 */
export function deriveCrossRate(
  ratesFromUsd: Record<string, number>,
  fromCurrency: string,
  toCurrency: string,
): number | null {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();
  if (from === to) return 1;
  const fromRate = from === "USD" ? 1 : ratesFromUsd[from];
  const toRate = to === "USD" ? 1 : ratesFromUsd[to];
  if (
    typeof fromRate !== "number" ||
    typeof toRate !== "number" ||
    !Number.isFinite(fromRate) ||
    !Number.isFinite(toRate) ||
    fromRate <= 0 ||
    toRate <= 0
  ) {
    return null;
  }
  return toRate / fromRate;
}

export type FormattedFxRate = {
  unit: number;
  unitLabel: string;
  valueLabel: string;
  fullLabel: string;
};

/**
 * Format an FX rate for display. When `rate < 0.01` (e.g. VND, IDR, KRW, LAK),
 * automatically scales the base unit (100, 1,000, 10,000, ...) so the user never
 * sees `0.0000`, while keeping the underlying rate untouched for calculations.
 */
export function formatFxRateDisplay(
  rate: number,
  fromCurrency: string,
  toCurrency: string,
): FormattedFxRate {
  const from = fromCurrency.toUpperCase();
  const to = toCurrency.toUpperCase();

  let unit = 1;
  if (rate > 0 && rate < 0.01) {
    unit = 100;
    while (rate * unit < 0.05 && unit < 1_000_000) {
      unit *= 10;
    }
  }

  const scaled = rate * unit;
  const formattedValue =
    scaled >= 10
      ? scaled.toLocaleString("en-US", {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })
      : scaled.toFixed(4);
  const unitLabel = `${unit.toLocaleString("en-US")} ${from}`;
  const valueLabel = `${formattedValue} ${to}`;

  return {
    unit,
    unitLabel,
    valueLabel,
    fullLabel: `${unitLabel} = ${valueLabel}`,
  };
}

export type ComputedSplit = {
  memberId: string;
  shareValue: number | null;
  amountMinor: number;
  baseAmountMinor: number;
};

/**
 * Distributes `totalMinor` across `weights` using the largest-remainder method
 * so the returned integers sum to `totalMinor` exactly.
 */
function distributeByWeights(totalMinor: number, weights: number[]): number[] {
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  if (weights.length === 0 || totalWeight <= 0) {
    return weights.map(() => 0);
  }
  const exact = weights.map((w) => (totalMinor * w) / totalWeight);
  const floored = exact.map((val) => Math.floor(val));
  const remainder = totalMinor - floored.reduce((sum, val) => sum + val, 0);

  const remainders = exact
    .map((val, index) => ({ index, frac: val - floored[index] }))
    .sort((a, b) => {
      if (b.frac !== a.frac) return b.frac - a.frac;
      return a.index - b.index;
    });

  for (let i = 0; i < remainder; i += 1) {
    const target = remainders[i % remainders.length];
    if (target) floored[target.index] += 1;
  }
  return floored;
}

export function calculateEqualSplits(
  amountMinor: number,
  baseAmountMinor: number,
  memberIds: string[],
): { splits: ComputedSplit[] } | { error: string } {
  const uniqueIds = Array.from(new Set(memberIds));
  if (uniqueIds.length === 0) {
    return { error: "Select at least one member for the split." };
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    return { error: "Amount must be greater than zero." };
  }
  if (!Number.isInteger(baseAmountMinor) || baseAmountMinor < 0) {
    return { error: "Converted amount must be zero or greater." };
  }

  const weights = uniqueIds.map(() => 1);
  const amounts = distributeByWeights(amountMinor, weights);
  const baseAmounts = distributeByWeights(baseAmountMinor, weights);

  return {
    splits: uniqueIds.map((memberId, index) => ({
      memberId,
      shareValue: null,
      amountMinor: amounts[index],
      baseAmountMinor: baseAmounts[index],
    })),
  };
}

export function calculateExactSplits(
  amountMinor: number,
  baseAmountMinor: number,
  allocations: Array<{ memberId: string; amountMinor: number }>,
): { splits: ComputedSplit[] } | { error: string } {
  if (allocations.length === 0) {
    return { error: "Provide at least one member split." };
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    return { error: "Amount must be greater than zero." };
  }
  const seen = new Set<string>();
  let sum = 0;
  for (const item of allocations) {
    if (seen.has(item.memberId)) {
      return { error: "Duplicate member in split." };
    }
    seen.add(item.memberId);
    if (!Number.isInteger(item.amountMinor) || item.amountMinor < 0) {
      return { error: "Split amounts must be non-negative." };
    }
    sum += item.amountMinor;
  }
  if (sum !== amountMinor) {
    return { error: "Exact split amounts must add up to the total expense." };
  }

  const nonZero = allocations.filter((item) => item.amountMinor > 0);
  if (nonZero.length === 0) {
    return { error: "At least one member must have an amount greater than zero." };
  }

  const weights = nonZero.map((item) => item.amountMinor);
  const baseAmounts = distributeByWeights(baseAmountMinor, weights);

  return {
    splits: nonZero.map((item, index) => ({
      memberId: item.memberId,
      shareValue: null,
      amountMinor: item.amountMinor,
      baseAmountMinor: baseAmounts[index],
    })),
  };
}

export function calculateShareSplits(
  amountMinor: number,
  baseAmountMinor: number,
  shares: Array<{ memberId: string; shareValue: number }>,
): { splits: ComputedSplit[] } | { error: string } {
  if (shares.length === 0) {
    return { error: "Provide at least one member share." };
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    return { error: "Amount must be greater than zero." };
  }
  const seen = new Set<string>();
  const validShares: Array<{ memberId: string; shareValue: number }> = [];
  for (const item of shares) {
    if (seen.has(item.memberId)) {
      return { error: "Duplicate member in split." };
    }
    seen.add(item.memberId);
    if (typeof item.shareValue !== "number" || !Number.isFinite(item.shareValue) || item.shareValue < 0) {
      return { error: "Share values must be valid non-negative numbers." };
    }
    if (item.shareValue > 0) {
      validShares.push({
        memberId: item.memberId,
        shareValue: Math.round(item.shareValue * 10000) / 10000,
      });
    }
  }
  if (validShares.length === 0) {
    return { error: "At least one member must have a share greater than zero." };
  }

  const weights = validShares.map((item) => item.shareValue);
  const amounts = distributeByWeights(amountMinor, weights);
  const baseAmounts = distributeByWeights(baseAmountMinor, weights);

  return {
    splits: validShares.map((item, index) => ({
      memberId: item.memberId,
      shareValue: item.shareValue,
      amountMinor: amounts[index],
      baseAmountMinor: baseAmounts[index],
    })),
  };
}

export function calculateSettlementSplits(
  amountMinor: number,
  baseAmountMinor: number,
  paidByMemberId: string,
  receiverMemberId: string,
): { splits: ComputedSplit[] } | { error: string } {
  if (!receiverMemberId) {
    return { error: "Select the member receiving the settlement." };
  }
  if (paidByMemberId === receiverMemberId) {
    return { error: "Payer and receiver must be different members." };
  }
  if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
    return { error: "Settlement amount must be greater than zero." };
  }
  return {
    splits: [
      {
        memberId: receiverMemberId,
        shareValue: null,
        amountMinor,
        baseAmountMinor,
      },
    ],
  };
}

export type BalanceEntryInput = {
  entry_type: "expense" | "settlement";
  paid_by_member_id: string;
  base_amount_minor: number;
  splits: Array<{
    member_id: string;
    base_amount_minor: number;
  }>;
};

export type MemberBalance = {
  memberId: string;
  paidMinor: number;
  owedMinor: number;
  netMinor: number;
};

export type SuggestedSettlement = {
  fromMemberId: string;
  toMemberId: string;
  amountMinor: number;
};

export function computeBalancesAndSettlements(
  memberIds: string[],
  entries: BalanceEntryInput[],
): {
  balances: MemberBalance[];
  settlements: SuggestedSettlement[];
  totalSpentMinor: number;
} {
  const paidMap = new Map<string, number>();
  const owedMap = new Map<string, number>();
  for (const id of memberIds) {
    paidMap.set(id, 0);
    owedMap.set(id, 0);
  }

  let totalSpentMinor = 0;

  for (const entry of entries) {
    if (entry.entry_type === "expense") {
      totalSpentMinor += entry.base_amount_minor;
    }
    paidMap.set(
      entry.paid_by_member_id,
      (paidMap.get(entry.paid_by_member_id) ?? 0) + entry.base_amount_minor,
    );
    for (const split of entry.splits) {
      owedMap.set(
        split.member_id,
        (owedMap.get(split.member_id) ?? 0) + split.base_amount_minor,
      );
    }
  }

  const balances: MemberBalance[] = memberIds.map((memberId) => {
    const paidMinor = paidMap.get(memberId) ?? 0;
    const owedMinor = owedMap.get(memberId) ?? 0;
    return {
      memberId,
      paidMinor,
      owedMinor,
      netMinor: paidMinor - owedMinor,
    };
  });

  // Greedy minimum-transfer debt simplifier
  const creditors = balances
    .filter((b) => b.netMinor > 0)
    .map((b) => ({ memberId: b.memberId, amount: b.netMinor }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const debtors = balances
    .filter((b) => b.netMinor < 0)
    .map((b) => ({ memberId: b.memberId, amount: -b.netMinor }))
    .sort((a, b) => b.amount - a.amount || a.memberId.localeCompare(b.memberId));

  const settlements: SuggestedSettlement[] = [];
  let cIdx = 0;
  let dIdx = 0;

  while (cIdx < creditors.length && dIdx < debtors.length) {
    const creditor = creditors[cIdx];
    const debtor = debtors[dIdx];
    const transfer = Math.min(creditor.amount, debtor.amount);
    if (transfer > 0) {
      settlements.push({
        fromMemberId: debtor.memberId,
        toMemberId: creditor.memberId,
        amountMinor: transfer,
      });
    }
    creditor.amount -= transfer;
    debtor.amount -= transfer;
    if (creditor.amount <= 0) cIdx += 1;
    if (debtor.amount <= 0) dIdx += 1;
  }

  return {
    balances,
    settlements,
    totalSpentMinor,
  };
}
