import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { deleteVaultR2ObjectsInBatches } from "@/lib/r2";
import { isUuid } from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: { vaultIds?: unknown };
  try {
    body = (await request.json()) as { vaultIds?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  if (!Array.isArray(body.vaultIds) || body.vaultIds.length === 0) {
    return NextResponse.json({ error: "Select at least one Vault to delete." }, { status: 400 });
  }

  const vaultIds = [...new Set(body.vaultIds.filter(isUuid))].slice(0, 50);
  if (vaultIds.length === 0) {
    return NextResponse.json({ error: "No valid Vault IDs provided." }, { status: 400 });
  }

  const { data: ownedVaults, error: loadError } = await supabase
    .from("trip_vaults")
    .select("id")
    .eq("owner_id", user.id)
    .in("id", vaultIds);

  if (loadError) {
    return apiErrorResponse("api/vault/bulk-delete", loadError, "Request failed. Please try again.", 500);
  }

  const ownedIds = (ownedVaults ?? []).map((v) => v.id);
  if (ownedIds.length === 0) {
    return NextResponse.json({ error: "No matching Vaults found." }, { status: 404 });
  }

  const { data: attachments } = await supabase
    .from("vault_attachments")
    .select("r2_key")
    .eq("owner_id", user.id)
    .in("vault_id", ownedIds);

  const r2Keys = (attachments ?? []).map((att) => att.r2_key);

  const { error: deleteError } = await supabase
    .from("trip_vaults")
    .delete()
    .eq("owner_id", user.id)
    .in("id", ownedIds);

  if (deleteError) {
    return apiErrorResponse("api/vault/bulk-delete", deleteError, "Request failed. Please try again.", 500);
  }

  if (r2Keys.length > 0) {
    await deleteVaultR2ObjectsInBatches(r2Keys);
  }

  return NextResponse.json({ deletedIds: ownedIds });
}
