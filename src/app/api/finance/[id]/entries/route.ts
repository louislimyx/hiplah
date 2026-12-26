import { apiErrorResponse } from "@/lib/apiError";
import { readJson } from "@/lib/plans";
import {
  ENTRY_SELECT,
  getOwnedTracker,
  loadTrackerDetail,
} from "@/lib/finance";
import { validateEntryInput } from "@/lib/financeEntries";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const auth = await getOwnedTracker(id);
  if (auth.response) return auth.response;

  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const validated = await validateEntryInput({
    supabase: auth.supabase,
    trackerId: auth.tracker.id,
    baseCurrency: auth.tracker.base_currency,
    planId: auth.tracker.plan_id,
    input,
  });
  if ("error" in validated) {
    return Response.json(
      { error: validated.error },
      { status: validated.status },
    );
  }

  const payload = validated.data;

  // Deduplicate via client_tx_id if provided
  if (payload.client_tx_id) {
    const { data: existing } = await auth.supabase
      .from("expense_entries")
      .select("id")
      .eq("tracker_id", auth.tracker.id)
      .eq("client_tx_id", payload.client_tx_id)
      .maybeSingle();
    if (existing) {
      const detail = await loadTrackerDetail(
        auth.supabase,
        auth.user.id,
        auth.tracker,
      );
      const entry = detail.entries.find((e) => e.id === existing.id) ?? null;
      return Response.json({
        entry,
        deduplicated: true,
        balances: detail.balances,
        settlements: detail.settlements,
        total_spent_minor: detail.total_spent_minor,
      });
    }
  }

  const { data: insertedEntry, error: insertError } = await auth.supabase
    .from("expense_entries")
    .insert({
      tracker_id: auth.tracker.id,
      client_tx_id: payload.client_tx_id,
      entry_type: payload.entry_type,
      title: payload.title,
      category: payload.category,
      amount_minor: payload.amount_minor,
      currency: payload.currency,
      fx_rate: payload.fx_rate,
      base_amount_minor: payload.base_amount_minor,
      paid_by_member_id: payload.paid_by_member_id,
      split_type: payload.split_type,
      plan_day_id: payload.plan_day_id,
      expense_date: payload.expense_date,
      notes: payload.notes,
    })
    .select(ENTRY_SELECT)
    .single();

  if (insertError) {
    const status = insertError.code === "23505" ? 409 : 500;
    return apiErrorResponse("api/finance/[id]/entries", insertError, "Request failed. Please try again.", status);
  }

  const { error: splitsError } = await auth.supabase
    .from("expense_entry_splits")
    .insert(
      payload.splits.map((s) => ({
        entry_id: insertedEntry.id,
        member_id: s.memberId,
        share_value: s.shareValue,
        amount_minor: s.amountMinor,
        base_amount_minor: s.baseAmountMinor,
      })),
    );

  if (splitsError) {
    await auth.supabase
      .from("expense_entries")
      .delete()
      .eq("id", insertedEntry.id)
      .eq("tracker_id", auth.tracker.id);
    return apiErrorResponse("api/finance/[id]/entries", splitsError, "Request failed. Please try again.", 500);
  }

  await auth.supabase
    .from("expense_trackers")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", auth.tracker.id)
    .eq("owner_id", auth.user.id);

  try {
    const detail = await loadTrackerDetail(
      auth.supabase,
      auth.user.id,
      auth.tracker,
    );
    const entry = detail.entries.find((e) => e.id === insertedEntry.id) ?? null;
    return Response.json(
      {
        entry,
        balances: detail.balances,
        settlements: detail.settlements,
        total_spent_minor: detail.total_spent_minor,
      },
      { status: 201 },
    );
  } catch (error) {
    return apiErrorResponse("api/finance/[id]/entries", error, "Entry created, but unable to recompute balances.", 500);
  }
}
