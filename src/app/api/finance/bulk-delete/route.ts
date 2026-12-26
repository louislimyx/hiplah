import { apiErrorResponse } from "@/lib/apiError";
import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";

const MAX_BULK_TRACKER_DELETE = 50;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  let input: { trackerIds?: unknown };
  try {
    input = (await request.json()) as { trackerIds?: unknown };
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!Array.isArray(input.trackerIds)) {
    return Response.json(
      { error: "Select at least one expense tracker to delete." },
      { status: 400 },
    );
  }

  const uniqueTrackerIds = [
    ...new Set(
      input.trackerIds
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim()),
    ),
  ];

  if (
    uniqueTrackerIds.length === 0 ||
    uniqueTrackerIds.some((id) => !isUuid(id))
  ) {
    return Response.json(
      { error: "Invalid expense tracker IDs provided." },
      { status: 400 },
    );
  }

  if (uniqueTrackerIds.length > MAX_BULK_TRACKER_DELETE) {
    return Response.json(
      {
        error: `You can delete up to ${MAX_BULK_TRACKER_DELETE} expense trackers per request.`,
      },
      { status: 400 },
    );
  }

  // FK cascades delete members, entries, and splits while leaving linked
  // plans and photo chapters completely untouched.
  const { data: deletedRows, error: deleteError } = await supabase
    .from("expense_trackers")
    .delete()
    .eq("owner_id", user.id)
    .in("id", uniqueTrackerIds)
    .select("id");

  if (deleteError) {
    return apiErrorResponse("api/finance/bulk-delete", deleteError, "Request failed. Please try again.", 500);
  }

  const deletedIds = (deletedRows ?? []).map((row) => row.id);

  revalidatePath("/dashboard/finance");
  revalidatePath("/dashboard/plans");
  revalidatePath("/dashboard");

  return Response.json({
    deletedIds,
    deletedCount: deletedIds.length,
  });
}
