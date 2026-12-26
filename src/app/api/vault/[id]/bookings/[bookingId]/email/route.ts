import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/apiError";
import { createClient } from "@/lib/supabase/server";
import { getOwnedVault, isUuid } from "@/lib/vault";

type Context = { params: Promise<{ id: string; bookingId: string }> };

export async function GET(_request: Request, context: Context) {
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

  const { data: booking, error } = await supabase
    .from("vault_bookings")
    .select(
      "id, source_email_from, source_email_subject, source_email_received_at, email_text_body, email_html_snapshot",
    )
    .eq("id", bookingId)
    .eq("vault_id", vault.id)
    .maybeSingle();

  if (error) {
    return apiErrorResponse(
      "api/vault/[id]/bookings/[bookingId]/email",
      error,
      "Unable to load original email.",
      500,
    );
  }

  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  return NextResponse.json(
    {
      booking_id: booking.id,
      source_email_from: booking.source_email_from,
      source_email_subject: booking.source_email_subject,
      source_email_received_at: booking.source_email_received_at,
      email_text_body: booking.email_text_body,
      email_html_snapshot: booking.email_html_snapshot,
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
      },
    },
  );
}
