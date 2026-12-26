import { apiErrorResponse } from "@/lib/apiError";
import { readJson } from "@/lib/plans";
import { getOwnedTracker, loadTrackerDetail } from "@/lib/finance";
import { validateBatchImportEntries } from "@/lib/financeEntries";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const auth = await getOwnedTracker(id);
  if (auth.response) return auth.response;

  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const validated = await validateBatchImportEntries({
    supabase: auth.supabase,
    trackerId: auth.tracker.id,
    baseCurrency: auth.tracker.base_currency,
    planId: auth.tracker.plan_id,
    rawEntries: input.entries,
  });
  if ("error" in validated) {
    return Response.json(
      { error: validated.error },
      { status: validated.status },
    );
  }

  const rows = validated.data;
  const txIds = rows.map((row) => row.client_tx_id);

  // Deduplicate accidental double-clicks via client_tx_id
  const { data: existingRows, error: existingError } = await auth.supabase
    .from("expense_entries")
    .select("client_tx_id")
    .eq("tracker_id", auth.tracker.id)
    .in("client_tx_id", txIds);

  if (existingError) {
    return apiErrorResponse("api/finance/[id]/import", existingError, "Request failed. Please try again.", 500);
  }

  const existingTxIds = new Set(
    (existingRows ?? [])
      .map((row) => row.client_tx_id)
      .filter((value): value is string => Boolean(value)),
  );
  const rowsToInsert = rows.filter((row) => !existingTxIds.has(row.client_tx_id));

  let importedCount = 0;

  if (rowsToInsert.length > 0) {
    const { data: insertedEntries, error: insertError } = await auth.supabase
      .from("expense_entries")
      .insert(
        rowsToInsert.map((row) => ({
          tracker_id: auth.tracker.id,
          client_tx_id: row.client_tx_id,
          entry_type: row.entry_type,
          title: row.title,
          category: row.category,
          amount_minor: row.amount_minor,
          currency: row.currency,
          fx_rate: row.fx_rate,
          base_amount_minor: row.base_amount_minor,
          paid_by_member_id: row.paid_by_member_id,
          split_type: row.split_type,
          plan_day_id: row.plan_day_id,
          expense_date: row.expense_date,
          notes: row.notes,
        })),
      )
      .select("id, client_tx_id");

    if (insertError) {
      const status = insertError.code === "23505" ? 409 : 500;
      return apiErrorResponse("api/finance/[id]/import", insertError, "Request failed. Please try again.", status);
    }

    const entryIdByTxId = new Map<string, string>();
    const insertedIds: string[] = [];
    for (const inserted of insertedEntries ?? []) {
      insertedIds.push(inserted.id);
      if (inserted.client_tx_id) {
        entryIdByTxId.set(inserted.client_tx_id, inserted.id);
      }
    }

    const splitsToInsert: Array<{
      entry_id: string;
      member_id: string;
      share_value: number | null;
      amount_minor: number;
      base_amount_minor: number;
    }> = [];

    for (const row of rowsToInsert) {
      const entryId = entryIdByTxId.get(row.client_tx_id);
      if (!entryId) continue;
      for (const split of row.splits) {
        splitsToInsert.push({
          entry_id: entryId,
          member_id: split.memberId,
          share_value: split.shareValue,
          amount_minor: split.amountMinor,
          base_amount_minor: split.baseAmountMinor,
        });
      }
    }

    if (splitsToInsert.length > 0) {
      const { error: splitsError } = await auth.supabase
        .from("expense_entry_splits")
        .insert(splitsToInsert);

      if (splitsError) {
        if (insertedIds.length > 0) {
          await auth.supabase
            .from("expense_entries")
            .delete()
            .in("id", insertedIds)
            .eq("tracker_id", auth.tracker.id);
        }
        return apiErrorResponse("api/finance/[id]/import", splitsError, "Request failed. Please try again.", 500);
      }
    }

    importedCount = insertedIds.length;

    await auth.supabase
      .from("expense_trackers")
      .update({ updated_at: new Date().toISOString() })
      .eq("id", auth.tracker.id)
      .eq("owner_id", auth.user.id);
  }

  try {
    const detail = await loadTrackerDetail(
      auth.supabase,
      auth.user.id,
      auth.tracker,
    );
    return Response.json(
      {
        importedCount,
        entries: detail.entries,
        balances: detail.balances,
        settlements: detail.settlements,
        total_spent_minor: detail.total_spent_minor,
      },
      { status: importedCount > 0 ? 201 : 200 },
    );
  } catch (error) {
    return apiErrorResponse("api/finance/[id]/import", error, "Expenses imported, but unable to recompute balances.", 500);
  }
}
