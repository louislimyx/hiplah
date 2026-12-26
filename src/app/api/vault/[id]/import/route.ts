import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { MAX_VAULT_BOOKINGS_PER_VAULT } from "@/lib/quotas";
import { MAX_VAULT_IMPORT_ROWS } from "@/lib/vaultImport";
import {
  VAULT_BOOKING_SELECT,
  getOwnedVault,
  parseVaultBookingInput,
  sanitizeVaultDetailsJson,
} from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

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

  let body: { bookings?: unknown };
  try {
    body = (await request.json()) as { bookings?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  if (!Array.isArray(body.bookings) || body.bookings.length === 0) {
    return NextResponse.json(
      { error: "Select at least one booking to import." },
      { status: 400 },
    );
  }
  if (body.bookings.length > MAX_VAULT_IMPORT_ROWS) {
    return NextResponse.json(
      { error: `You can import at most ${MAX_VAULT_IMPORT_ROWS} bookings at once.` },
      { status: 400 },
    );
  }

  const { count: existingCount, error: countError } = await supabase
    .from("vault_bookings")
    .select("id", { count: "exact", head: true })
    .eq("vault_id", vault.id);

  if (countError) {
    return apiErrorResponse("api/vault/[id]/import", countError, "Request failed. Please try again.", 500);
  }

  const remainingSlots = MAX_VAULT_BOOKINGS_PER_VAULT - (existingCount ?? 0);
  if (remainingSlots <= 0) {
    return NextResponse.json(
      {
        error: `This Vault has reached its ${MAX_VAULT_BOOKINGS_PER_VAULT}-booking limit.`,
      },
      { status: 403 },
    );
  }

  const rowsToInsert = [];
  for (const rawRow of body.bookings.slice(0, remainingSlots)) {
    const parsed = parseVaultBookingInput(rawRow);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    rowsToInsert.push({
      vault_id: vault.id,
      ...parsed.data,
      source_type: "ai_import" as const,
    });
  }

  const { data: inserted, error: insertError } = await supabase
    .from("vault_bookings")
    .insert(rowsToInsert)
    .select(VAULT_BOOKING_SELECT);

  if (insertError) {
    return apiErrorResponse("api/vault/[id]/import", insertError, "Request failed. Please try again.", 400);
  }

  await supabase
    .from("trip_vaults")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", vault.id)
    .eq("owner_id", user.id);

  return NextResponse.json(
    {
      importedCount: (inserted ?? []).length,
      bookings: (inserted ?? []).map((row) => ({
        ...row,
        details_json: sanitizeVaultDetailsJson(row.details_json as Json),
        attachments: [],
      })),
    },
    { status: 201 },
  );
}
