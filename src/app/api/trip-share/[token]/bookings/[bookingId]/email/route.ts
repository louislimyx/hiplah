import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { apiErrorResponse } from "@/lib/apiError";
import { createServiceClient } from "@/lib/supabase/service";
import {
  loadUnifiedCompanionAuth,
  unifiedCompanionCookieName,
  verifyUnifiedCompanionSession,
} from "@/lib/unifiedCompanionAuth";
import { isUuid } from "@/lib/vault";

type Context = { params: Promise<{ token: string; bookingId: string }> };

export async function GET(_request: Request, context: Context) {
  const { token, bookingId } = await context.params;
  if (!isUuid(bookingId)) {
    return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });
  }

  const auth = await loadUnifiedCompanionAuth(token);
  if (!auth || !auth.is_enabled || !auth.share_vault) {
    return NextResponse.json(
      { error: "This companion trip link is not active." },
      { status: 404 },
    );
  }

  if (auth.pin_hash && auth.pin_salt) {
    const cookieStore = await cookies();
    const cookieVal = cookieStore.get(
      unifiedCompanionCookieName(auth.link_id),
    )?.value;
    const session = verifyUnifiedCompanionSession(cookieVal, auth);
    if (!session) {
      return NextResponse.json(
        { error: "Enter the PIN to access this trip." },
        { status: 401 },
      );
    }
  }

  const service = createServiceClient();
  const { data, error } = await service.rpc("get_companion_booking_email", {
    p_token: token,
    p_booking_id: bookingId,
  });

  if (error) {
    return apiErrorResponse(
      "api/trip-share/[token]/bookings/[bookingId]/email",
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
