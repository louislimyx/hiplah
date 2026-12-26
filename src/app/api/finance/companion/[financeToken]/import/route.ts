import { apiErrorResponse } from "@/lib/apiError";
import { readJson } from "@/lib/plans";
import { createServiceClient } from "@/lib/supabase/service";
import {
  loadFinanceCompanionDetail,
  requireUnlockedFinanceCompanion,
} from "@/lib/financeCompanionAuth";
import { validateBatchImportEntries } from "@/lib/financeEntries";

type Context = { params: Promise<{ financeToken: string }> };

export async function POST(request: Request, context: Context) {
  const { financeToken } = await context.params;
  const check = await requireUnlockedFinanceCompanion(financeToken);
  if (check.response) return check.response;

  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const service = createServiceClient();
  const { data: trackerMeta, error: metaError } = await service
    .from("expense_trackers")
    .select("id, base_currency, plan_id")
    .eq("id", check.auth.tracker_id)
    .maybeSingle();

  if (metaError || !trackerMeta) {
    return Response.json(
      { error: "Unable to load expense tracker." },
      { status: 500 },
    );
  }

  const validated = await validateBatchImportEntries({
    supabase: service,
    trackerId: trackerMeta.id,
    baseCurrency: trackerMeta.base_currency,
    planId: trackerMeta.plan_id,
    rawEntries: input.entries,
  });
  if ("error" in validated) {
    return Response.json(
      { error: validated.error },
      { status: validated.status },
    );
  }

  const rawAddedBy =
    typeof input.added_by === "string"
      ? input.added_by.trim().slice(0, 50)
      : typeof input.addedBy === "string"
        ? input.addedBy.trim().slice(0, 50)
        : null;

  let importedCount = 0;

  for (const row of validated.data) {
    const { error: rpcError } = await service.rpc(
      "upsert_finance_companion_entry",
      {
        p_tracker_id: trackerMeta.id,
        p_entry_id: null,
        p_client_tx_id: row.client_tx_id,
        p_entry_type: row.entry_type,
        p_title: row.title,
        p_category: row.category,
        p_amount_minor: row.amount_minor,
        p_currency: row.currency,
        p_fx_rate: row.fx_rate,
        p_base_amount_minor: row.base_amount_minor,
        p_paid_by_member_id: row.paid_by_member_id,
        p_split_type: row.split_type,
        p_plan_day_id: row.plan_day_id,
        p_expense_date: row.expense_date,
        p_notes: row.notes,
        p_added_by: rawAddedBy || null,
        p_splits: row.splits.map((s) => ({
          member_id: s.memberId,
          share_value: s.shareValue,
          amount_minor: s.amountMinor,
          base_amount_minor: s.baseAmountMinor,
        })),
      },
    );

    if (rpcError) {
      return apiErrorResponse("api/finance/companion/[financeToken]/import", rpcError, "Request failed. Please try again.", 400);
    }
    importedCount += 1;
  }

  const detail = await loadFinanceCompanionDetail(trackerMeta.id);

  return Response.json(
    {
      importedCount,
      entries: detail?.entries ?? [],
      balances: detail?.balances ?? [],
      settlements: detail?.settlements ?? [],
      total_spent_minor: detail?.total_spent_minor ?? 0,
    },
    { status: 201 },
  );
}
