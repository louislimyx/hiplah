import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import {
  MAX_STORAGE_BYTES_PER_USER,
  MAX_VAULT_ATTACHMENTS_PER_BOOKING,
  MAX_VAULT_FILE_SIZE_BYTES,
  formatBytes,
} from "@/lib/quotas";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import {
  deleteVaultR2ObjectsInBatches,
  detectVaultMagicMimeType,
  getVaultObjectHeaderBytes,
  headVaultObject,
} from "@/lib/r2";
import {
  VAULT_ATTACHMENT_CLIENT_SELECT,
  getOwnedVault,
  isUuid,
  parseOptionalText,
} from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";

type Context = { params: Promise<{ id: string; bookingId: string }> };

function sanitizeFilename(raw: unknown): string {
  if (typeof raw !== "string") return "booking-file";
  const cleaned = raw
    .trim()
    .replace(/[\r\n\t/\\:*?"<>|]/g, "_")
    .slice(0, 140);
  return cleaned || "booking-file";
}

export async function POST(request: Request, context: Context) {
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

  const { data: booking } = await supabase
    .from("vault_bookings")
    .select("id")
    .eq("id", bookingId)
    .eq("vault_id", vault.id)
    .maybeSingle();
  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  let body: {
    r2Key?: unknown;
    filename?: unknown;
    fileHash?: unknown;
    isPrimary?: unknown;
  };
  try {
    body = (await request.json()) as {
      r2Key?: unknown;
      filename?: unknown;
      fileHash?: unknown;
      isPrimary?: unknown;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const expectedPrefix = `vault/${vault.id}/${booking.id}/`;
  const r2Key = typeof body.r2Key === "string" ? body.r2Key.trim() : "";
  if (!r2Key.startsWith(expectedPrefix) || r2Key.includes("..")) {
    return NextResponse.json({ error: "Invalid file key." }, { status: 400 });
  }

  // 1. Verify object exists and inspect size via HeadObject
  let actualSize = 0;
  try {
    const head = await headVaultObject(r2Key);
    actualSize = Number(head.ContentLength ?? 0);
  } catch {
    return NextResponse.json(
      { error: "Uploaded file was not found in storage." },
      { status: 404 },
    );
  }

  if (actualSize <= 0 || actualSize > MAX_VAULT_FILE_SIZE_BYTES) {
    await deleteVaultR2ObjectsInBatches([r2Key]);
    return NextResponse.json(
      {
        error: `Files must be ${formatBytes(MAX_VAULT_FILE_SIZE_BYTES)} or smaller.`,
      },
      { status: 413 },
    );
  }

  // 2. Magic-byte validation (blocks spoofed HTML, SVG, scripts, or renamed binaries)
  let detectedMime;
  try {
    const headerBytes = await getVaultObjectHeaderBytes(r2Key, 16);
    detectedMime = detectVaultMagicMimeType(headerBytes);
  } catch {
    await deleteVaultR2ObjectsInBatches([r2Key]);
    return NextResponse.json(
      { error: "Unable to verify uploaded file contents." },
      { status: 400 },
    );
  }

  if (!detectedMime) {
    await deleteVaultR2ObjectsInBatches([r2Key]);
    return NextResponse.json(
      {
        error:
          "Unsupported file format. Only valid PDF, JPEG, PNG, and WebP files are allowed.",
      },
      { status: 415 },
    );
  }

  // 3. Re-check attachment cap and unified account storage quota
  const { count: existingCount } = await supabase
    .from("vault_attachments")
    .select("id", { count: "exact", head: true })
    .eq("booking_id", booking.id)
    .eq("owner_id", user.id);

  if ((existingCount ?? 0) >= MAX_VAULT_ATTACHMENTS_PER_BOOKING) {
    await deleteVaultR2ObjectsInBatches([r2Key]);
    return NextResponse.json(
      {
        error: `Each booking can hold up to ${MAX_VAULT_ATTACHMENTS_PER_BOOKING} files.`,
      },
      { status: 403 },
    );
  }

  try {
    const usage = await getUserQuotaUsage(supabase);
    if (usage.totalStorageBytes + actualSize > MAX_STORAGE_BYTES_PER_USER) {
      await deleteVaultR2ObjectsInBatches([r2Key]);
      return NextResponse.json(
        {
          error: `Your account has reached the Friends Beta ${formatBytes(MAX_STORAGE_BYTES_PER_USER)} storage limit.`,
        },
        { status: 403 },
      );
    }
  } catch (error) {
    await deleteVaultR2ObjectsInBatches([r2Key]);
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]/attachments/confirm", error, "Unable to verify quota.", 500);
  }

  const isPrimary =
    typeof body.isPrimary === "boolean"
      ? body.isPrimary
      : (existingCount ?? 0) === 0;

  if (isPrimary) {
    await supabase
      .from("vault_attachments")
      .update({ is_primary: false })
      .eq("booking_id", booking.id)
      .eq("owner_id", user.id);
  }

  const { data: inserted, error: insertError } = await supabase
    .from("vault_attachments")
    .insert({
      vault_id: vault.id,
      booking_id: booking.id,
      owner_id: user.id,
      r2_key: r2Key,
      original_filename: sanitizeFilename(body.filename),
      mime_type: detectedMime,
      file_size_bytes: actualSize,
      file_hash: parseOptionalText(body.fileHash, 128),
      is_primary: isPrimary,
    })
    .select(VAULT_ATTACHMENT_CLIENT_SELECT)
    .single();

  if (insertError) {
    await deleteVaultR2ObjectsInBatches([r2Key]);
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]/attachments/confirm", insertError, "Request failed. Please try again.", 400);
  }

  await supabase
    .from("trip_vaults")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", vault.id)
    .eq("owner_id", user.id);

  return NextResponse.json(
    {
      attachment: {
        ...inserted,
        file_size_bytes: Number(inserted.file_size_bytes),
      },
    },
    { status: 201 },
  );
}
