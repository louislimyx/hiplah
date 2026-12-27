import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { deleteVaultR2ObjectsInBatches } from "@/lib/r2";
import {
  VAULT_ATTACHMENT_CLIENT_SELECT,
  VAULT_BOOKING_SELECT,
  getOwnedVault,
  isUuid,
  parseVaultBookingInput,
  parseVaultVisibility,
  sanitizeVaultDetailsJson,
} from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";
import type { Database, Json } from "@/types/database";

type Context = { params: Promise<{ id: string; bookingId: string }> };

export async function PATCH(request: Request, context: Context) {
  const { id, bookingId } = await context.params;
  if (!isUuid(bookingId)) {
    return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });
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

  let rawBody: Record<string, unknown>;
  try {
    rawBody = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  // Fast-path toggle for visibility only (from Detail Drawer switch)
  const keys = Object.keys(rawBody);
  let updatePayload: Database["public"]["Tables"]["vault_bookings"]["Update"];

  if (keys.length === 1 && keys[0] === "visibility") {
    updatePayload = {
      visibility: parseVaultVisibility(rawBody.visibility),
      updated_at: new Date().toISOString(),
    };
  } else if (keys.length === 1 && keys[0] === "needs_review") {
    updatePayload = {
      needs_review: Boolean(rawBody.needs_review),
      ...(rawBody.needs_review === false ? { status: "confirmed" } : {}),
      updated_at: new Date().toISOString(),
    };
  } else {
    const parsed = parseVaultBookingInput(rawBody);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    updatePayload = {
      ...parsed.data,
      needs_review: false,
      updated_at: new Date().toISOString(),
    };
  }

  const { data: booking, error } = await supabase
    .from("vault_bookings")
    .update(updatePayload)
    .eq("id", bookingId)
    .eq("vault_id", vault.id)
    .select(VAULT_BOOKING_SELECT)
    .maybeSingle();

  if (error) {
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]", error, "Request failed. Please try again.", 400);
  }
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  const { data: attachments } = await supabase
    .from("vault_attachments")
    .select(VAULT_ATTACHMENT_CLIENT_SELECT)
    .eq("booking_id", booking.id)
    .eq("owner_id", user.id)
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: true });

  await supabase
    .from("trip_vaults")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", vault.id)
    .eq("owner_id", user.id);

  const isInboundEmail =
    booking.source === "email_forward" ||
    booking.source_type === "email_inbound" ||
    Boolean(booking.source_email_message_id);

  return NextResponse.json({
    booking: {
      ...booking,
      email_text_body: null,
      email_html_snapshot: null,
      has_email_body: isInboundEmail,
      has_email_html: isInboundEmail,
      details_json: sanitizeVaultDetailsJson(booking.details_json as Json),
      attachments: (attachments ?? []).map((att) => ({
        ...att,
        file_size_bytes: Number(att.file_size_bytes),
      })),
    },
  });
}

export async function DELETE(_request: Request, context: Context) {
  const { id, bookingId } = await context.params;
  if (!isUuid(bookingId)) {
    return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });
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

  const { data: attachments } = await supabase
    .from("vault_attachments")
    .select("r2_key")
    .eq("vault_id", vault.id)
    .eq("booking_id", bookingId)
    .eq("owner_id", user.id);

  const r2Keys = (attachments ?? []).map((att) => att.r2_key);

  const { error } = await supabase
    .from("vault_bookings")
    .delete()
    .eq("id", bookingId)
    .eq("vault_id", vault.id);

  if (error) {
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]", error, "Request failed. Please try again.", 500);
  }

  if (r2Keys.length > 0) {
    await deleteVaultR2ObjectsInBatches(r2Keys);
  }

  await supabase
    .from("trip_vaults")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", vault.id)
    .eq("owner_id", user.id);

  return NextResponse.json({ deletedId: bookingId });
}
