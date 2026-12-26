import { apiErrorResponse } from "@/lib/apiError";
import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/plans";
import { createClient } from "@/lib/supabase/server";

const MAX_BULK_PLAN_DELETE = 50;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  let input: { planIds?: unknown };
  try {
    input = (await request.json()) as { planIds?: unknown };
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!Array.isArray(input.planIds)) {
    return Response.json(
      { error: "Select at least one plan to delete." },
      { status: 400 },
    );
  }

  const uniquePlanIds = [
    ...new Set(
      input.planIds
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim()),
    ),
  ];

  if (uniquePlanIds.length === 0 || uniquePlanIds.some((id) => !isUuid(id))) {
    return Response.json(
      { error: "Invalid plan IDs provided." },
      { status: 400 },
    );
  }

  if (uniquePlanIds.length > MAX_BULK_PLAN_DELETE) {
    return Response.json(
      {
        error: `You can delete up to ${MAX_BULK_PLAN_DELETE} plans per request.`,
      },
      { status: 400 },
    );
  }

  // Postgres cascades trip_plan_days and trip_plan_stops while leaving
  // linked photo chapters and subchapters completely untouched.
  const { data: deletedRows, error: deleteError } = await supabase
    .from("trip_plans")
    .delete()
    .eq("owner_id", user.id)
    .in("id", uniquePlanIds)
    .select("id");

  if (deleteError) {
    return apiErrorResponse("api/plans/bulk-delete", deleteError, "Request failed. Please try again.", 500);
  }

  const deletedIds = (deletedRows ?? []).map((row) => row.id);

  revalidatePath("/dashboard/plans");
  revalidatePath("/dashboard");

  return Response.json({
    deletedIds,
    deletedCount: deletedIds.length,
  });
}
