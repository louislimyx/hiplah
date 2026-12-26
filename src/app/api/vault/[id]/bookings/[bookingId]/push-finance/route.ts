import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import {
  calculateEqualSplits,
  convertMinorAmount,
  EXPENSE_CATEGORIES,
  normalizeCurrencyCode,
} from "@/lib/financeMath";
import {
  getOwnedVault,
  isUuid,
  parseDateOnly,
  parseRequiredText,
} from "@/lib/vault";
import { formatVaultDayKey } from "@/lib/vault-types";
import { createClient } from "@/lib/supabase/server";

type Context = { params: Promise<{ id: string; bookingId: string }> };

function defaultFinanceCategory(vaultCategory: string): string {
  switch (vaultCategory) {
    case "hotel":
      return "Stay";
    case "flight":
    case "car_rental":
    case "train_ferry":
      return "Transport";
    case "tour":
    case "ticket":
      return "Activities";
    default:
      return "General";
  }
}

export async function POST(request: Request, context: Context) {
  const { id, bookingId } = await context.params;
  if (!isUuid(bookingId)) {
    return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const vault = await getOwnedVault(supabase, user.id, id);
  if (!vault) {
    return NextResponse.json({ error: "Vault not found." }, { status: 404 });
  }
  if (!vault.finance_tracker_id) {
    return NextResponse.json(
      { error: "Link an Expense Tracker in Settings before pushing bookings." },
      { status: 400 },
    );
  }

  const { data: tracker } = await supabase
    .from("expense_trackers")
    .select("id, base_currency, plan_id")
    .eq("id", vault.finance_tracker_id)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!tracker) {
    return NextResponse.json(
      { error: "Linked Expense Tracker not found." },
      { status: 404 },
    );
  }

  const { data: booking } = await supabase
    .from("vault_bookings")
    .select(
      "id, category, visibility, title, start_at, timezone, amount_minor, currency, pushed_finance_entry_id",
    )
    .eq("id", bookingId)
    .eq("vault_id", vault.id)
    .maybeSingle();
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  // Idempotency check: block duplicate if previously pushed entry still exists
  let wasPreviouslyDeleted = false;
  if (booking.pushed_finance_entry_id) {
    const { data: existingEntry } = await supabase
      .from("expense_entries")
      .select("id")
      .eq("id", booking.pushed_finance_entry_id)
      .eq("tracker_id", tracker.id)
      .maybeSingle();
    if (existingEntry) {
      return NextResponse.json(
        { error: "This booking is already logged in your Expense Tracker." },
        { status: 409 },
      );
    }
    wasPreviouslyDeleted = true;
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const titleRes = parseRequiredText(
    body.title ?? booking.title,
    140,
    "Expense title",
  );
  if (!titleRes.ok) {
    return NextResponse.json({ error: titleRes.error }, { status: 400 });
  }

  const rawCategory =
    typeof body.category === "string"
      ? body.category.trim()
      : defaultFinanceCategory(booking.category);
  const category = (EXPENSE_CATEGORIES as readonly string[]).includes(
    rawCategory,
  ) && rawCategory !== "Settlement"
    ? rawCategory
    : defaultFinanceCategory(booking.category);

  const amountMinor = Number(body.amountMinor ?? booking.amount_minor);
  if (!Number.isInteger(amountMinor) || amountMinor <= 0 || amountMinor > 1_000_000_000) {
    return NextResponse.json(
      { error: "Enter a valid amount greater than zero." },
      { status: 400 },
    );
  }

  const currency = normalizeCurrencyCode(body.currency ?? booking.currency);
  if (!currency) {
    return NextResponse.json(
      { error: "Select a supported 3-letter currency." },
      { status: 400 },
    );
  }

  const fxRate =
    currency === tracker.base_currency ? 1 : Number(body.fxRate);
  if (!Number.isFinite(fxRate) || fxRate <= 0) {
    return NextResponse.json(
      { error: "Enter a valid FX exchange rate greater than zero." },
      { status: 400 },
    );
  }

  const baseAmountMinor = convertMinorAmount(
    amountMinor,
    currency,
    tracker.base_currency,
    fxRate,
  );

  // Verify members belong to this Expense Tracker
  const { data: members } = await supabase
    .from("expense_tracker_members")
    .select("id")
    .eq("tracker_id", tracker.id);

  const validMemberIds = new Set((members ?? []).map((m) => m.id));
  const paidByMemberId =
    typeof body.paidByMemberId === "string" ? body.paidByMemberId.trim() : "";
  if (!validMemberIds.has(paidByMemberId)) {
    return NextResponse.json(
      { error: "Select a valid member who paid." },
      { status: 400 },
    );
  }

  const requestedSplitIds = Array.isArray(body.splitMemberIds)
    ? body.splitMemberIds.filter(
        (m): m is string => typeof m === "string" && validMemberIds.has(m),
      )
    : [];

  if (requestedSplitIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least one member for the split." },
      { status: 400 },
    );
  }

  const splitResult = calculateEqualSplits(
    amountMinor,
    baseAmountMinor,
    requestedSplitIds,
  );
  if ("error" in splitResult) {
    return NextResponse.json({ error: splitResult.error }, { status: 400 });
  }

  const rawDate =
    typeof body.expenseDate === "string"
      ? parseDateOnly(body.expenseDate)
      : booking.start_at
        ? parseDateOnly(formatVaultDayKey(booking.start_at, booking.timezone))
        : null;

  let planDayId: string | null = null;
  if (typeof body.planDayId === "string" && isUuid(body.planDayId) && tracker.plan_id) {
    const { data: validDay } = await supabase
      .from("trip_plan_days")
      .select("id")
      .eq("id", body.planDayId)
      .eq("plan_id", tracker.plan_id)
      .maybeSingle();
    if (validDay) planDayId = validDay.id;
  }

  const clientTxId = wasPreviouslyDeleted
    ? `vault_booking:${booking.id}:${Date.now()}`
    : `vault_booking:${booking.id}`;

  const { data: createdEntry, error: entryError } = await supabase
    .from("expense_entries")
    .insert({
      tracker_id: tracker.id,
      client_tx_id: clientTxId,
      entry_type: "expense",
      title: titleRes.value,
      category,
      amount_minor: amountMinor,
      currency,
      fx_rate: Math.round(fxRate * 1e8) / 1e8,
      base_amount_minor: baseAmountMinor,
      paid_by_member_id: paidByMemberId,
      split_type: "equal",
      plan_day_id: planDayId,
      expense_date: rawDate,
      notes: "Added from hiplah Vault",
    })
    .select("id")
    .single();

  if (entryError || !createdEntry) {
    if (entryError?.code === "23505") {
      return NextResponse.json(
        { error: "This booking is already logged in your Expense Tracker." },
        { status: 409 },
      );
    }
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]/push-finance", entryError, "Unable to log expense.", 400);
  }

  const { error: splitsError } = await supabase
    .from("expense_entry_splits")
    .insert(
      splitResult.splits.map((s) => ({
        entry_id: createdEntry.id,
        member_id: s.memberId,
        share_value: s.shareValue,
        amount_minor: s.amountMinor,
        base_amount_minor: s.baseAmountMinor,
      })),
    );

  if (splitsError) {
    await supabase
      .from("expense_entries")
      .delete()
      .eq("id", createdEntry.id)
      .eq("tracker_id", tracker.id);
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]/push-finance", splitsError, "Request failed. Please try again.", 400);
  }

  const bookingUpdates: {
    pushed_finance_entry_id: string;
    updated_at: string;
    amount_minor?: number;
    currency?: string;
  } = {
    pushed_finance_entry_id: createdEntry.id,
    updated_at: new Date().toISOString(),
  };

  if (Boolean(body.saveCostToBooking) && booking.amount_minor === null) {
    bookingUpdates.amount_minor = amountMinor;
    bookingUpdates.currency = currency;
  }

  await supabase
    .from("vault_bookings")
    .update(bookingUpdates)
    .eq("id", booking.id)
    .eq("vault_id", vault.id);

  await supabase
    .from("expense_trackers")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", tracker.id)
    .eq("owner_id", user.id);

  return NextResponse.json(
    {
      entryId: createdEntry.id,
      trackerId: tracker.id,
      savedAmountMinor: bookingUpdates.amount_minor ?? booking.amount_minor,
      savedCurrency: bookingUpdates.currency ?? booking.currency,
    },
    { status: 201 },
  );
}
