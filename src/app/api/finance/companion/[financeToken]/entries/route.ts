import { apiErrorResponse } from "@/lib/apiError";
import { readJson } from "@/lib/plans";
import { createServiceClient } from "@/lib/supabase/service";
import {
  loadFinanceCompanionDetail,
  requireUnlockedFinanceCompanion,
} from "@/lib/financeCompanionAuth";
import { validateEntryInput } from "@/lib/financeEntries";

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

  const validated = await validateEntryInput({
    supabase: service,
    trackerId: trackerMeta.id,
    baseCurrency: trackerMeta.base_currency,
    planId: trackerMeta.plan_id,
    input,
  });
  if ("error" in validated) {
    return Response.json(
      { error: validated.error },
      { status: validated.status },
    );
  }

  const payload = validated.data;
  const rawAddedBy =
    typeof input.added_by === "string"
      ? input.added_by.trim().slice(0, 50)
      : typeof input.addedBy === "string"
        ? input.addedBy.trim().slice(0, 50)
        : null;

  const { data: entryJson, error: rpcError } = await service.rpc(
    "upsert_finance_companion_entry",
    {
      p_tracker_id: trackerMeta.id,
      p_entry_id: null,
      p_client_tx_id: payload.client_tx_id,
      p_entry_type: payload.entry_type,
      p_title: payload.title,
      p_category: payload.category,
      p_amount_minor: payload.amount_minor,
      p_currency: payload.currency,
      p_fx_rate: payload.fx_rate,
      p_base_amount_minor: payload.base_amount_minor,
      p_paid_by_member_id: payload.paid_by_member_id,
      p_split_type: payload.split_type,
      p_plan_day_id: payload.plan_day_id,
      p_expense_date: payload.expense_date,
      p_notes: payload.notes,
      p_added_by: rawAddedBy || null,
      p_splits: payload.splits.map((s) => ({
        member_id: s.memberId,
        share_value: s.shareValue,
        amount_minor: s.amountMinor,
        base_amount_minor: s.baseAmountMinor,
      })),
    },
  );

  if (rpcError) {
    return apiErrorResponse("api/finance/companion/[financeToken]/entries", rpcError, "Request failed. Please try again.", 400);
  }

  const detail = await loadFinanceCompanionDetail(trackerMeta.id);
  const createdId =
    entryJson && typeof entryJson === "object" && "id" in entryJson
      ? String((entryJson as { id?: unknown }).id)
      : null;
  const entry =
    detail?.entries.find((item) => item.id === createdId) ?? null;

  return Response.json(
    {
      entry,
      balances: detail?.balances ?? [],
      settlements: detail?.settlements ?? [],
      total_spent_minor: detail?.total_spent_minor ?? 0,
    },
    { status: 201 },
  );
}
