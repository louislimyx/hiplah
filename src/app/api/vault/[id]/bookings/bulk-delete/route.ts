import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { deleteVaultR2ObjectsInBatches } from "@/lib/r2";
import { getOwnedVault, isUuid } from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";

type Context = { params: Promise<{ id: string }> };

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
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

  let body: { bookingIds?: unknown };
  try {
    body = (await request.json()) as { bookingIds?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  if (!Array.isArray(body.bookingIds) || body.bookingIds.length === 0) {
    return NextResponse.json(
      { error: "Select at least one booking to delete." },
      { status: 400 },
    );
  }

  const bookingIds = [...new Set(body.bookingIds.filter(isUuid))].slice(0, 100);
  if (bookingIds.length === 0) {
    return NextResponse.json(
      { error: "No valid booking IDs provided." },
      { status: 400 },
    );
  }

  const { data: attachments } = await supabase
    .from("vault_attachments")
    .select("r2_key")
    .eq("vault_id", vault.id)
    .eq("owner_id", user.id)
    .in("booking_id", bookingIds);

  const r2Keys = (attachments ?? []).map((att) => att.r2_key);

  const { data: deletedRows, error } = await supabase
    .from("vault_bookings")
    .delete()
    .eq("vault_id", vault.id)
    .in("id", bookingIds)
    .select("id");

  if (error) {
    return apiErrorResponse("api/vault/[id]/bookings/bulk-delete", error, "Request failed. Please try again.", 500);
  }

  if (r2Keys.length > 0) {
    await deleteVaultR2ObjectsInBatches(r2Keys);
  }

  await supabase
    .from("trip_vaults")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", vault.id)
    .eq("owner_id", user.id);

  return NextResponse.json({
    deletedIds: (deletedRows ?? []).map((row) => row.id),
  });
}
