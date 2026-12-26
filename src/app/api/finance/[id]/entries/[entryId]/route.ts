import { apiErrorResponse } from "@/lib/apiError";
import { isUuid, readJson } from "@/lib/plans";
import { getOwnedTracker, loadTrackerDetail } from "@/lib/finance";
import { validateEntryInput } from "@/lib/financeEntries";

type Context = { params: Promise<{ id: string; entryId: string }> };

export async function PATCH(request: Request, context: Context) {
  const { id, entryId } = await context.params;
  const auth = await getOwnedTracker(id);
  if (auth.response) return auth.response;

  if (!isUuid(entryId)) {
    return Response.json({ error: "Invalid entry ID." }, { status: 400 });
  }

  const { data: existingEntry, error: lookupError } = await auth.supabase
    .from("expense_entries")
    .select("id")
    .eq("id", entryId)
    .eq("tracker_id", auth.tracker.id)
    .maybeSingle();
  if (lookupError) {
    return apiErrorResponse("api/finance/[id]/entries/[entryId]", lookupError, "Request failed. Please try again.", 500);
  }
  if (!existingEntry) {
    return Response.json({ error: "Expense entry not found." }, { status: 404 });
  }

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

  const { error: updateError } = await auth.supabase
    .from("expense_entries")
    .update({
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
      updated_at: new Date().toISOString(),
    })
    .eq("id", entryId)
    .eq("tracker_id", auth.tracker.id);

  if (updateError) {
    return apiErrorResponse("api/finance/[id]/entries/[entryId]", updateError, "Request failed. Please try again.", 500);
  }

  const { error: deleteSplitsError } = await auth.supabase
    .from("expense_entry_splits")
    .delete()
    .eq("entry_id", entryId);
  if (deleteSplitsError) {
    return apiErrorResponse("api/finance/[id]/entries/[entryId]", deleteSplitsError, "Request failed. Please try again.", 500);
  }

  const { error: insertSplitsError } = await auth.supabase
    .from("expense_entry_splits")
    .insert(
      payload.splits.map((s) => ({
        entry_id: entryId,
        member_id: s.memberId,
        share_value: s.shareValue,
        amount_minor: s.amountMinor,
        base_amount_minor: s.baseAmountMinor,
      })),
    );
  if (insertSplitsError) {
    return apiErrorResponse("api/finance/[id]/entries/[entryId]", insertSplitsError, "Request failed. Please try again.", 500);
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
    const entry = detail.entries.find((e) => e.id === entryId) ?? null;
    return Response.json({
      entry,
      balances: detail.balances,
      settlements: detail.settlements,
      total_spent_minor: detail.total_spent_minor,
    });
  } catch (error) {
    return apiErrorResponse("api/finance/[id]/entries/[entryId]", error, "Entry updated, but unable to recompute balances.", 500);
  }
}

export async function DELETE(_request: Request, context: Context) {
  const { id, entryId } = await context.params;
  const auth = await getOwnedTracker(id);
  if (auth.response) return auth.response;

  if (!isUuid(entryId)) {
    return Response.json({ error: "Invalid entry ID." }, { status: 400 });
  }

  const { error: deleteError } = await auth.supabase
    .from("expense_entries")
    .delete()
    .eq("id", entryId)
    .eq("tracker_id", auth.tracker.id);

  if (deleteError) {
    return apiErrorResponse("api/finance/[id]/entries/[entryId]", deleteError, "Request failed. Please try again.", 500);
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
    return Response.json({
      deleted: true,
      id: entryId,
      balances: detail.balances,
      settlements: detail.settlements,
      total_spent_minor: detail.total_spent_minor,
    });
  } catch (error) {
    return apiErrorResponse("api/finance/[id]/entries/[entryId]", error, "Entry deleted, but unable to recompute balances.", 500);
  }
}
