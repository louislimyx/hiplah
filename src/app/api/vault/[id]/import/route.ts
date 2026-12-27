import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { MAX_VAULT_BOOKINGS_PER_VAULT } from "@/lib/quotas";
import { MAX_VAULT_IMPORT_ROWS } from "@/lib/vaultImport";
import {
  VAULT_ATTACHMENT_CLIENT_SELECT,
  VAULT_BOOKING_SELECT,
  getOwnedVault,
  isUuid,
  parseVaultBookingInput,
  sanitizeVaultDetailsJson,
  type ParsedVaultBookingInput,
} from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";
import type { Json } from "@/types/database";

type Context = { params: Promise<{ id: string }> };

function normalizeCodeKey(code: string | null | undefined): string | null {
  if (!code) return null;
  const clean = code.replace(/[^a-z0-9]/gi, "").toUpperCase();
  return clean.length >= 4 ? clean : null;
}

function datePrefix(iso: string | null | undefined): string {
  return iso ? iso.slice(0, 10) : "";
}

function withEmailPresenceFlags<
  T extends {
    source?: string;
    source_type?: string;
    source_email_message_id?: string | null;
    details_json: unknown;
  },
>(row: T) {
  const isInboundEmail =
    row.source === "email_forward" ||
    row.source_type === "email_inbound" ||
    Boolean(row.source_email_message_id);
  return {
    ...row,
    email_text_body: null,
    email_html_snapshot: null,
    has_email_body: isInboundEmail,
    has_email_html: isInboundEmail,
    details_json: sanitizeVaultDetailsJson(row.details_json as Json),
  };
}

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

  let body: {
    bookings?: unknown;
    targetBookingId?: unknown;
    updateExistingIds?: unknown;
    allowDuplicates?: unknown;
  };
  try {
    body = (await request.json()) as typeof body;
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
      {
        error: `You can import at most ${MAX_VAULT_IMPORT_ROWS} bookings at once.`,
      },
      { status: 400 },
    );
  }

  const targetBookingId =
    typeof body.targetBookingId === "string" && body.targetBookingId.trim()
      ? body.targetBookingId.trim()
      : null;
  if (targetBookingId && !isUuid(targetBookingId)) {
    return NextResponse.json(
      { error: "Invalid target booking ID." },
      { status: 400 },
    );
  }

  const updateMap = new Map<number, string>();
  if (
    body.updateExistingIds &&
    typeof body.updateExistingIds === "object" &&
    !Array.isArray(body.updateExistingIds)
  ) {
    for (const [k, v] of Object.entries(
      body.updateExistingIds as Record<string, unknown>,
    )) {
      const idx = Number(k);
      if (Number.isInteger(idx) && idx >= 0 && typeof v === "string" && isUuid(v)) {
        updateMap.set(idx, v);
      }
    }
  }
  if (targetBookingId) {
    updateMap.set(0, targetBookingId);
  }

  const parsedRows: ParsedVaultBookingInput[] = [];
  for (const rawRow of body.bookings) {
    const parsed = parseVaultBookingInput(rawRow);
    if (!parsed.ok) {
      return NextResponse.json({ error: parsed.error }, { status: 400 });
    }
    parsedRows.push(parsed.data);
  }

  // Load existing bookings in this Vault for slot checks, target verification, and duplicate checks
  const { data: existingBookings, error: existingError } = await supabase
    .from("vault_bookings")
    .select("id, title, confirmation_code, start_at, visibility")
    .eq("vault_id", vault.id);

  if (existingError) {
    return apiErrorResponse(
      "api/vault/[id]/import",
      existingError,
      "Unable to verify existing bookings.",
      500,
    );
  }

  const existingList = existingBookings ?? [];
  const existingById = new Map(existingList.map((b) => [b.id, b]));

  for (const updateId of updateMap.values()) {
    if (!existingById.has(updateId)) {
      return NextResponse.json(
        { error: "Target booking not found in this Vault." },
        { status: 404 },
      );
    }
  }

  const indicesToInsert: number[] = [];
  for (let i = 0; i < parsedRows.length; i += 1) {
    if (!updateMap.has(i)) indicesToInsert.push(i);
  }

  // Server-side duplicate protection for newly inserted rows (unless allowDuplicates === true)
  const allowDuplicates = body.allowDuplicates === true;
  if (!allowDuplicates && indicesToInsert.length > 0) {
    for (const idx of indicesToInsert) {
      const row = parsedRows[idx];
      const rowCode = normalizeCodeKey(row.confirmation_code);
      const rowDate = datePrefix(row.start_at);
      const rowTitle = row.title.trim().toLowerCase();

      const match = existingList.find((existing) => {
        const existingCode = normalizeCodeKey(existing.confirmation_code);
        const existingDate = datePrefix(existing.start_at);
        if (rowCode && existingCode && rowCode === existingCode) {
          if (!rowDate || !existingDate || rowDate === existingDate) {
            return true;
          }
        }
        if (
          rowDate &&
          existingDate &&
          rowDate === existingDate &&
          existing.title.trim().toLowerCase() === rowTitle
        ) {
          return true;
        }
        return false;
      });

      if (match) {
        const label = row.confirmation_code
          ? `A booking with PNR ${row.confirmation_code} already exists.`
          : `A booking titled "${row.title}" already exists on that date.`;
        return NextResponse.json(
          {
            error: label,
            duplicateBookingId: match.id,
          },
          { status: 409 },
        );
      }
    }
  }

  const remainingSlots = MAX_VAULT_BOOKINGS_PER_VAULT - existingList.length;
  if (indicesToInsert.length > 0 && remainingSlots <= 0) {
    return NextResponse.json(
      {
        error: `This Vault has reached its ${MAX_VAULT_BOOKINGS_PER_VAULT}-booking limit.`,
      },
      { status: 403 },
    );
  }

  const nowIso = new Date().toISOString();
  const updatedBookings = [];

  // 1. Apply in-place updates (preserving attachments, email snapshot, and existing visibility)
  for (const [idx, bookingId] of updateMap.entries()) {
    const parsed = parsedRows[idx];
    const existingRow = existingById.get(bookingId)!;
    if (!parsed) continue;

    const { data: updated, error: updateErr } = await supabase
      .from("vault_bookings")
      .update({
        category: parsed.category,
        status: parsed.status === "cancelled" ? "cancelled" : "confirmed",
        visibility: existingRow.visibility,
        title: parsed.title,
        provider: parsed.provider,
        confirmation_code: parsed.confirmation_code,
        start_at: parsed.start_at,
        end_at: parsed.end_at,
        timezone: parsed.timezone,
        end_timezone: parsed.end_timezone,
        all_day: parsed.all_day,
        location_name: parsed.location_name,
        address: parsed.address,
        local_address: parsed.local_address,
        map_url: parsed.map_url,
        free_cancel_until: parsed.free_cancel_until,
        amount_minor: parsed.amount_minor,
        currency: parsed.currency,
        details_json: parsed.details_json,
        notes: parsed.notes,
        needs_review: false,
        updated_at: nowIso,
      })
      .eq("id", bookingId)
      .eq("vault_id", vault.id)
      .select(VAULT_BOOKING_SELECT)
      .single();

    if (updateErr || !updated) {
      return apiErrorResponse(
        "api/vault/[id]/import",
        updateErr,
        "Unable to update booking.",
        400,
      );
    }

    const { data: attachments } = await supabase
      .from("vault_attachments")
      .select(VAULT_ATTACHMENT_CLIENT_SELECT)
      .eq("booking_id", updated.id)
      .eq("owner_id", user.id)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true });

    updatedBookings.push({
      ...withEmailPresenceFlags(updated),
      attachments: (attachments ?? []).map((att) => ({
        ...att,
        file_size_bytes: Number(att.file_size_bytes),
      })),
    });
  }

  // 2. Insert any remaining new bookings
  const insertedBookings = [];
  if (indicesToInsert.length > 0) {
    const rowsToInsert = indicesToInsert
      .slice(0, Math.max(0, remainingSlots))
      .map((idx) => ({
        vault_id: vault.id,
        ...parsedRows[idx],
        source_type: "ai_import" as const,
      }));

    if (rowsToInsert.length > 0) {
      const { data: inserted, error: insertError } = await supabase
        .from("vault_bookings")
        .insert(rowsToInsert)
        .select(VAULT_BOOKING_SELECT);

      if (insertError) {
        return apiErrorResponse(
          "api/vault/[id]/import",
          insertError,
          "Request failed. Please try again.",
          400,
        );
      }

      for (const row of inserted ?? []) {
        insertedBookings.push({
          ...withEmailPresenceFlags(row),
          attachments: [],
        });
      }
    }
  }

  await supabase
    .from("trip_vaults")
    .update({ updated_at: nowIso })
    .eq("id", vault.id)
    .eq("owner_id", user.id);

  return NextResponse.json(
    {
      updatedCount: updatedBookings.length,
      importedCount: insertedBookings.length,
      updatedBookings,
      insertedBookings,
      bookings: [...updatedBookings, ...insertedBookings],
    },
    { status: insertedBookings.length > 0 ? 201 : 200 },
  );
}
