import { apiErrorResponse } from "@/lib/apiError";
import { isUuid } from "@/lib/plans";
import { getOwnedTracker, loadTrackerDetail } from "@/lib/finance";

type Context = { params: Promise<{ id: string }> };

const MAX_BULK_ENTRY_DELETE = 200;

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const auth = await getOwnedTracker(id);
  if (auth.response) return auth.response;

  let input: { entryIds?: unknown };
  try {
    input = (await request.json()) as { entryIds?: unknown };
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!Array.isArray(input.entryIds)) {
    return Response.json(
      { error: "Select at least one expense to delete." },
      { status: 400 },
    );
  }

  const uniqueEntryIds = [
    ...new Set(
      input.entryIds
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim()),
    ),
  ];

  if (uniqueEntryIds.length === 0 || uniqueEntryIds.some((eid) => !isUuid(eid))) {
    return Response.json(
      { error: "Invalid expense IDs provided." },
      { status: 400 },
    );
  }

  if (uniqueEntryIds.length > MAX_BULK_ENTRY_DELETE) {
    return Response.json(
      {
        error: `You can delete up to ${MAX_BULK_ENTRY_DELETE} expenses per request.`,
      },
      { status: 400 },
    );
  }

  const { data: deletedRows, error: deleteError } = await auth.supabase
    .from("expense_entries")
    .delete()
    .eq("tracker_id", auth.tracker.id)
    .in("id", uniqueEntryIds)
    .select("id");

  if (deleteError) {
    return apiErrorResponse("api/finance/[id]/entries/bulk-delete", deleteError, "Request failed. Please try again.", 500);
  }

  const deletedIds = (deletedRows ?? []).map((row) => row.id);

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
      deletedIds,
      deletedCount: deletedIds.length,
      balances: detail.balances,
      settlements: detail.settlements,
      total_spent_minor: detail.total_spent_minor,
    });
  } catch (error) {
    return apiErrorResponse("api/finance/[id]/entries/bulk-delete", error, "Expenses deleted, but unable to recompute balances.", 500);
  }
}
