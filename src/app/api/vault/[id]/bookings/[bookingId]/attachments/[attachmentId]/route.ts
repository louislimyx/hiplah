import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { deleteVaultR2ObjectsInBatches } from "@/lib/r2";
import { getOwnedVault, isUuid } from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";

type Context = {
  params: Promise<{ id: string; bookingId: string; attachmentId: string }>;
};

export async function PATCH(_request: Request, context: Context) {
  const { id, bookingId, attachmentId } = await context.params;
  if (!isUuid(bookingId) || !isUuid(attachmentId)) {
    return NextResponse.json({ error: "Invalid ID." }, { status: 400 });
  }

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

  await supabase
    .from("vault_attachments")
    .update({ is_primary: false })
    .eq("vault_id", vault.id)
    .eq("booking_id", bookingId)
    .eq("owner_id", user.id);

  const { data: updated, error } = await supabase
    .from("vault_attachments")
    .update({ is_primary: true })
    .eq("id", attachmentId)
    .eq("vault_id", vault.id)
    .eq("booking_id", bookingId)
    .eq("owner_id", user.id)
    .select("id")
    .maybeSingle();

  if (error) {
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]/attachments/[attachmentId]", error, "Request failed. Please try again.", 500);
  }
  if (!updated) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }

  return NextResponse.json({ primaryAttachmentId: updated.id });
}

export async function DELETE(_request: Request, context: Context) {
  const { id, bookingId, attachmentId } = await context.params;
  if (!isUuid(bookingId) || !isUuid(attachmentId)) {
    return NextResponse.json({ error: "Invalid ID." }, { status: 400 });
  }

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

  const { data: existing } = await supabase
    .from("vault_attachments")
    .select("id, r2_key, is_primary")
    .eq("id", attachmentId)
    .eq("vault_id", vault.id)
    .eq("booking_id", bookingId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (!existing) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }

  const { error } = await supabase
    .from("vault_attachments")
    .delete()
    .eq("id", existing.id)
    .eq("owner_id", user.id);

  if (error) {
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]/attachments/[attachmentId]", error, "Request failed. Please try again.", 500);
  }

  await deleteVaultR2ObjectsInBatches([existing.r2_key]);

  // Promote next remaining attachment to primary if the deleted one was primary
  if (existing.is_primary) {
    const { data: nextAtt } = await supabase
      .from("vault_attachments")
      .select("id")
      .eq("booking_id", bookingId)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();
    if (nextAtt) {
      await supabase
        .from("vault_attachments")
        .update({ is_primary: true })
        .eq("id", nextAtt.id)
        .eq("owner_id", user.id);
    }
  }

  return NextResponse.json({ deletedId: existing.id });
}
