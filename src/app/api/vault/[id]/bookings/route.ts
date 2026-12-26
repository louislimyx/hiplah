import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { MAX_VAULT_BOOKINGS_PER_VAULT } from "@/lib/quotas";
import {
  VAULT_BOOKING_SELECT,
  getOwnedVault,
  parseVaultBookingInput,
} from "@/lib/vault";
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

  const { count, error: countError } = await supabase
    .from("vault_bookings")
    .select("id", { count: "exact", head: true })
    .eq("vault_id", vault.id);

  if (countError) {
    return apiErrorResponse("api/vault/[id]/bookings", countError, "Request failed. Please try again.", 500);
  }
  if ((count ?? 0) >= MAX_VAULT_BOOKINGS_PER_VAULT) {
    return NextResponse.json(
      {
        error: `This Vault has reached its ${MAX_VAULT_BOOKINGS_PER_VAULT}-booking limit.`,
      },
      { status: 403 },
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const parsed = parseVaultBookingInput(rawBody);
  if (!parsed.ok) {
    return NextResponse.json({ error: parsed.error }, { status: 400 });
  }

  const { data: booking, error } = await supabase
    .from("vault_bookings")
    .insert({
      vault_id: vault.id,
      ...parsed.data,
      source_type: "manual",
    })
    .select(VAULT_BOOKING_SELECT)
    .single();

  if (error) {
    return apiErrorResponse("api/vault/[id]/bookings", error, "Request failed. Please try again.", 400);
  }

  await supabase
    .from("trip_vaults")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", vault.id)
    .eq("owner_id", user.id);

  return NextResponse.json(
    {
      booking: {
        ...booking,
        details_json: parsed.data.details_json,
        attachments: [],
      },
    },
    { status: 201 },
  );
}
