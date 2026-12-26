import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/apiError";
import { createServiceClient } from "@/lib/supabase/service";
import { isUuid } from "@/lib/vault";
import { requireUnlockedVaultCompanion } from "@/lib/vaultCompanionAuth";

type Context = { params: Promise<{ vaultToken: string; bookingId: string }> };

export async function GET(_request: Request, context: Context) {
  const { vaultToken, bookingId } = await context.params;
  if (!isUuid(bookingId)) {
    return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });
  }

  const unlocked = await requireUnlockedVaultCompanion(vaultToken);
  if (unlocked.response) return unlocked.response;

  const service = createServiceClient();
  const { data, error } = await service.rpc("get_vault_companion_booking_email", {
    p_vault_id: unlocked.auth.vault_id,
    p_booking_id: bookingId,
  });

  if (error) {
    return apiErrorResponse(
      "api/vault/companion/[vaultToken]/bookings/[bookingId]/email",
      error,
      "Unable to load original email.",
      500,
    );
  }

  const row = Array.isArray(data) ? data[0] : null;
  if (!row) {
    return NextResponse.json({ error: "Booking email not found." }, { status: 404 });
  }

  return NextResponse.json(
    {
      booking_id: row.booking_id,
      source_email_subject: row.source_email_subject,
      source_email_received_at: row.source_email_received_at,
      email_text_body: row.email_text_body,
      email_html_snapshot: row.email_html_snapshot,
    },
    {
      headers: {
        "Cache-Control": "private, no-store",
      },
    },
  );
}
