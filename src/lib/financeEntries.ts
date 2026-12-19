import "server-only";

import { randomUUID } from "node:crypto";
import { isRecord, isUuid, parseOptionalText, parseRequiredText } from "@/lib/plans";
import {
  calculateEqualSplits,
  calculateExactSplits,
  calculateSettlementSplits,
  calculateShareSplits,
  convertMinorAmount,
  EXPENSE_CATEGORIES,
  normalizeCurrencyCode,
  type ComputedSplit,
} from "@/lib/financeMath";
import { MAX_FINANCE_IMPORT_ROWS } from "@/lib/financeImport";
import type { FinanceClient } from "@/lib/finance";

const VALID_CATEGORIES = new Set<string>(EXPENSE_CATEGORIES);
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type ValidatedEntryPayload = {
  client_tx_id: string | null;
  entry_type: "expense" | "settlement";
  title: string;
  category: string;
  amount_minor: number;
  currency: string;
  fx_rate: number;
  base_amount_minor: number;
  paid_by_member_id: string;
  split_type: "equal" | "exact" | "shares" | "settlement";
  plan_day_id: string | null;
  expense_date: string | null;
  notes: string | null;
  splits: ComputedSplit[];
};

export async function validateEntryInput(params: {
  supabase: FinanceClient;
  trackerId: string;
  baseCurrency: string;
  planId: string | null;
  input: Record<string, unknown>;
}): Promise<{ data: ValidatedEntryPayload } | { error: string; status: number }> {
  const { supabase, trackerId, baseCurrency, planId, input } = params;

  const entryType =
    input.entry_type === "settlement" || input.entryType === "settlement"
      ? "settlement"
      : "expense";

  const titleParsed = parseRequiredText(input.title, "Title");
  if ("error" in titleParsed) {
    return { error: titleParsed.error ?? "Title is required.", status: 400 };
  }
  if (titleParsed.value.length > 120) {
    return { error: "Title must be 120 characters or fewer.", status: 400 };
  }

  const rawCategory =
    typeof input.category === "string" ? input.category.trim() : "";
  const category =
    entryType === "settlement"
      ? "Settlement"
      : VALID_CATEGORIES.has(rawCategory) && rawCategory !== "Settlement"
        ? rawCategory
        : "General";

  const currency = normalizeCurrencyCode(input.currency ?? baseCurrency);
  if (!currency) {
    return { error: "Select a valid currency.", status: 400 };
  }

  const amountMinor = Number(
    input.amount_minor !== undefined ? input.amount_minor : input.amountMinor,
  );
  if (
    !Number.isInteger(amountMinor) ||
    amountMinor <= 0 ||
    amountMinor > 1_000_000_000
  ) {
    return { error: "Amount must be a positive number.", status: 400 };
  }

  let fxRate = 1;
  if (currency !== baseCurrency) {
    const rawRate = Number(
      input.fx_rate !== undefined ? input.fx_rate : input.fxRate,
    );
    if (!Number.isFinite(rawRate) || rawRate <= 0 || rawRate > 1_000_000) {
      return { error: "Exchange rate must be a positive number.", status: 400 };
    }
    fxRate = Math.round(rawRate * 1e8) / 1e8;
  }

  const baseAmountMinor = convertMinorAmount(
    amountMinor,
    currency,
    baseCurrency,
    fxRate,
  );

  // Load tracker members for validation
  const { data: members, error: membersError } = await supabase
    .from("expense_tracker_members")
    .select("id")
    .eq("tracker_id", trackerId);
  if (membersError) {
    return { error: membersError.message, status: 500 };
  }
  const memberIdSet = new Set((members ?? []).map((m) => m.id));

  const paidByMemberId = String(
    input.paid_by_member_id ?? input.paidByMemberId ?? "",
  );
  if (!isUuid(paidByMemberId) || !memberIdSet.has(paidByMemberId)) {
    return { error: "Select a valid member who paid.", status: 400 };
  }

  const rawSplitType = String(
    input.split_type ?? input.splitType ?? (entryType === "settlement" ? "settlement" : "equal"),
  );
  const splitType: "equal" | "exact" | "shares" | "settlement" =
    entryType === "settlement"
      ? "settlement"
      : rawSplitType === "exact" || rawSplitType === "shares"
        ? rawSplitType
        : "equal";

  let splitResult: { splits: ComputedSplit[] } | { error: string };

  if (splitType === "settlement") {
    const receiverId = String(
      input.receiver_member_id ??
        input.receiverMemberId ??
        (Array.isArray(input.splits) && isRecord(input.splits[0])
          ? (input.splits[0].member_id ?? input.splits[0].memberId ?? "")
          : ""),
    );
    if (!isUuid(receiverId) || !memberIdSet.has(receiverId)) {
      return { error: "Select a valid member receiving the settlement.", status: 400 };
    }
    splitResult = calculateSettlementSplits(
      amountMinor,
      baseAmountMinor,
      paidByMemberId,
      receiverId,
    );
  } else if (splitType === "equal") {
    const rawIds = Array.isArray(input.split_member_ids)
      ? input.split_member_ids
      : Array.isArray(input.splitMemberIds)
        ? input.splitMemberIds
        : Array.isArray(input.splits)
          ? input.splits.map((s) =>
              isRecord(s) ? (s.member_id ?? s.memberId) : null,
            )
          : [];
    const validIds = rawIds
      .filter((v): v is string => typeof v === "string" && memberIdSet.has(v));
    splitResult = calculateEqualSplits(amountMinor, baseAmountMinor, validIds);
  } else if (splitType === "exact") {
    const rawSplits = Array.isArray(input.splits) ? input.splits : [];
    const allocations: Array<{ memberId: string; amountMinor: number }> = [];
    for (const item of rawSplits) {
      if (!isRecord(item)) continue;
      const memberId = String(item.member_id ?? item.memberId ?? "");
      if (!memberIdSet.has(memberId)) {
        return { error: "Split contains an invalid member.", status: 400 };
      }
      const amt = Number(
        item.amount_minor !== undefined ? item.amount_minor : item.amountMinor,
      );
      allocations.push({ memberId, amountMinor: amt });
    }
    splitResult = calculateExactSplits(amountMinor, baseAmountMinor, allocations);
  } else {
    const rawSplits = Array.isArray(input.splits) ? input.splits : [];
    const shares: Array<{ memberId: string; shareValue: number }> = [];
    for (const item of rawSplits) {
      if (!isRecord(item)) continue;
      const memberId = String(item.member_id ?? item.memberId ?? "");
      if (!memberIdSet.has(memberId)) {
        return { error: "Split contains an invalid member.", status: 400 };
      }
      const shareValue = Number(
        item.share_value !== undefined ? item.share_value : item.shareValue,
      );
      shares.push({ memberId, shareValue });
    }
    splitResult = calculateShareSplits(amountMinor, baseAmountMinor, shares);
  }

  if ("error" in splitResult) {
    return { error: splitResult.error, status: 400 };
  }

  // Optional plan_day_id
  let planDayId: string | null = null;
  const rawDayId =
    input.plan_day_id !== undefined ? input.plan_day_id : input.planDayId;
  if (rawDayId !== undefined && rawDayId !== null && rawDayId !== "") {
    if (typeof rawDayId !== "string" || !isUuid(rawDayId)) {
      return { error: "Invalid plan day ID.", status: 400 };
    }
    if (!planId) {
      return {
        error: "Link this tracker to a plan before assigning a day.",
        status: 400,
      };
    }
    const { data: day, error: dayError } = await supabase
      .from("trip_plan_days")
      .select("id")
      .eq("id", rawDayId)
      .eq("plan_id", planId)
      .maybeSingle();
    if (dayError) return { error: dayError.message, status: 500 };
    if (!day) {
      return {
        error: "Selected day does not belong to the linked plan.",
        status: 400,
      };
    }
    planDayId = day.id;
  }

  // Optional expense_date
  let expenseDate: string | null = null;
  const rawDate =
    input.expense_date !== undefined ? input.expense_date : input.expenseDate;
  if (rawDate !== undefined && rawDate !== null && rawDate !== "") {
    if (typeof rawDate !== "string" || !ISO_DATE_RE.test(rawDate.trim())) {
      return { error: "Expense date must be YYYY-MM-DD.", status: 400 };
    }
    expenseDate = rawDate.trim();
  }

  // Optional notes
  const notesParsed = parseOptionalText(input.notes, "Notes");
  if ("error" in notesParsed) {
    return { error: notesParsed.error ?? "Invalid notes.", status: 400 };
  }
  const notes = notesParsed.value ? notesParsed.value.slice(0, 500) : null;

  // Optional client_tx_id
  let clientTxId: string | null = null;
  const rawTxId =
    input.client_tx_id !== undefined ? input.client_tx_id : input.clientTxId;
  if (typeof rawTxId === "string" && rawTxId.trim()) {
    clientTxId = rawTxId.trim().slice(0, 80);
  }

  return {
    data: {
      client_tx_id: clientTxId,
      entry_type: entryType,
      title: titleParsed.value,
      category,
      amount_minor: amountMinor,
      currency,
      fx_rate: fxRate,
      base_amount_minor: baseAmountMinor,
      paid_by_member_id: paidByMemberId,
      split_type: splitType,
      plan_day_id: planDayId,
      expense_date: expenseDate,
      notes,
      splits: splitResult.splits,
    },
  };
}

export async function validateBatchImportEntries(params: {
  supabase: FinanceClient;
  trackerId: string;
  baseCurrency: string;
  planId: string | null;
  rawEntries: unknown;
}): Promise<
  { data: Array<ValidatedEntryPayload & { client_tx_id: string }> } | { error: string; status: number }
> {
  const { supabase, trackerId, baseCurrency, planId, rawEntries } = params;

  if (!Array.isArray(rawEntries) || rawEntries.length === 0) {
    return { error: "Provide at least one expense entry to import.", status: 400 };
  }
  if (rawEntries.length > MAX_FINANCE_IMPORT_ROWS) {
    return {
      error: `Import at most ${MAX_FINANCE_IMPORT_ROWS} expenses per batch.`,
      status: 400,
    };
  }

  const [{ data: members, error: membersError }, planDaysResult] =
    await Promise.all([
      supabase
        .from("expense_tracker_members")
        .select("id")
        .eq("tracker_id", trackerId),
      planId
        ? supabase.from("trip_plan_days").select("id").eq("plan_id", planId)
        : Promise.resolve({ data: [] as Array<{ id: string }>, error: null }),
    ]);

  if (membersError) {
    return { error: membersError.message, status: 500 };
  }
  if (planDaysResult.error) {
    return { error: planDaysResult.error.message, status: 500 };
  }

  const memberIdSet = new Set((members ?? []).map((m) => m.id));
  const planDayIdSet = new Set((planDaysResult.data ?? []).map((d) => d.id));
  const seenTxIds = new Set<string>();
  const validatedRows: Array<ValidatedEntryPayload & { client_tx_id: string }> = [];

  for (const [index, item] of rawEntries.entries()) {
    const rowLabel = `Row ${index + 1}`;
    if (!isRecord(item)) {
      return { error: `${rowLabel}: Invalid expense item.`, status: 400 };
    }

    const titleParsed = parseRequiredText(item.title, `${rowLabel} title`);
    if ("error" in titleParsed) {
      return {
        error: titleParsed.error ?? `${rowLabel}: Title is required.`,
        status: 400,
      };
    }
    if (titleParsed.value.length > 120) {
      return {
        error: `${rowLabel}: Title must be 120 characters or fewer.`,
        status: 400,
      };
    }

    const rawCategory =
      typeof item.category === "string" ? item.category.trim() : "";
    const category =
      VALID_CATEGORIES.has(rawCategory) && rawCategory !== "Settlement"
        ? rawCategory
        : "General";

    const currency = normalizeCurrencyCode(item.currency ?? baseCurrency);
    if (!currency) {
      return { error: `${rowLabel}: Unsupported currency.`, status: 400 };
    }

    const amountMinor = Number(
      item.amount_minor !== undefined ? item.amount_minor : item.amountMinor,
    );
    if (
      !Number.isInteger(amountMinor) ||
      amountMinor <= 0 ||
      amountMinor > 1_000_000_000
    ) {
      return {
        error: `${rowLabel}: Amount must be a positive number.`,
        status: 400,
      };
    }

    let fxRate = 1;
    if (currency !== baseCurrency) {
      const rawRate = Number(
        item.fx_rate !== undefined ? item.fx_rate : item.fxRate,
      );
      if (!Number.isFinite(rawRate) || rawRate <= 0 || rawRate > 1_000_000) {
        return {
          error: `${rowLabel}: Exchange rate must be a positive number.`,
          status: 400,
        };
      }
      fxRate = Math.round(rawRate * 1e8) / 1e8;
    }

    let baseAmountMinor = convertMinorAmount(
      amountMinor,
      currency,
      baseCurrency,
      fxRate,
    );
    // Preserve exact statement-billed minor units if within 1 minor unit of derived rate
    const rawExplicitBase =
      item.base_amount_minor !== undefined
        ? Number(item.base_amount_minor)
        : item.baseAmountMinor !== undefined
          ? Number(item.baseAmountMinor)
          : NaN;
    if (
      currency !== baseCurrency &&
      Number.isInteger(rawExplicitBase) &&
      rawExplicitBase >= 0 &&
      Math.abs(rawExplicitBase - baseAmountMinor) <= 1
    ) {
      baseAmountMinor = rawExplicitBase;
    }

    const paidByMemberId = String(
      item.paid_by_member_id ?? item.paidByMemberId ?? "",
    );
    if (!isUuid(paidByMemberId) || !memberIdSet.has(paidByMemberId)) {
      return {
        error: `${rowLabel}: Select a valid member who paid.`,
        status: 400,
      };
    }

    const rawSplitMemberIds = Array.isArray(item.split_member_ids)
      ? item.split_member_ids
      : Array.isArray(item.splitMemberIds)
        ? item.splitMemberIds
        : [];
    const validSplitIds = rawSplitMemberIds.filter(
      (v): v is string => typeof v === "string" && memberIdSet.has(v),
    );
    const splitResult = calculateEqualSplits(
      amountMinor,
      baseAmountMinor,
      validSplitIds,
    );
    if ("error" in splitResult) {
      return { error: `${rowLabel}: ${splitResult.error}`, status: 400 };
    }

    let planDayId: string | null = null;
    const rawDayId =
      item.plan_day_id !== undefined ? item.plan_day_id : item.planDayId;
    if (rawDayId !== undefined && rawDayId !== null && rawDayId !== "") {
      if (typeof rawDayId !== "string" || !isUuid(rawDayId)) {
        return { error: `${rowLabel}: Invalid plan day ID.`, status: 400 };
      }
      if (!planId || !planDayIdSet.has(rawDayId)) {
        return {
          error: `${rowLabel}: Selected day does not belong to the linked plan.`,
          status: 400,
        };
      }
      planDayId = rawDayId;
    }

    let expenseDate: string | null = null;
    const rawDate =
      item.expense_date !== undefined ? item.expense_date : item.expenseDate;
    if (rawDate !== undefined && rawDate !== null && rawDate !== "") {
      if (typeof rawDate !== "string" || !ISO_DATE_RE.test(rawDate.trim())) {
        return {
          error: `${rowLabel}: Expense date must be YYYY-MM-DD.`,
          status: 400,
        };
      }
      expenseDate = rawDate.trim();
    }

    const notesParsed = parseOptionalText(item.notes, `${rowLabel} notes`);
    if ("error" in notesParsed) {
      return {
        error: notesParsed.error ?? `${rowLabel}: Invalid notes.`,
        status: 400,
      };
    }
    const notes = notesParsed.value ? notesParsed.value.slice(0, 500) : null;

    const rawTxId =
      item.client_tx_id !== undefined ? item.client_tx_id : item.clientTxId;
    let clientTxId =
      typeof rawTxId === "string" && rawTxId.trim()
        ? rawTxId.trim().slice(0, 80)
        : `ai-${randomUUID()}`;
    if (seenTxIds.has(clientTxId)) {
      clientTxId = `ai-${randomUUID()}`;
    }
    seenTxIds.add(clientTxId);

    validatedRows.push({
      client_tx_id: clientTxId,
      entry_type: "expense",
      title: titleParsed.value,
      category,
      amount_minor: amountMinor,
      currency,
      fx_rate: fxRate,
      base_amount_minor: baseAmountMinor,
      paid_by_member_id: paidByMemberId,
      split_type: "equal",
      plan_day_id: planDayId,
      expense_date: expenseDate,
      notes,
      splits: splitResult.splits,
    });
  }

  return { data: validatedRows };
}
