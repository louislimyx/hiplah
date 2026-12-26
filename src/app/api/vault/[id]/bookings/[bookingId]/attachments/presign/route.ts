import { apiErrorResponse } from "@/lib/apiError";
import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  MAX_STORAGE_BYTES_PER_USER,
  MAX_VAULT_ATTACHMENTS_PER_BOOKING,
  MAX_VAULT_FILE_SIZE_BYTES,
  formatBytes,
} from "@/lib/quotas";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import {
  generateVaultPresignedPutUrl,
  type VaultAllowedMimeType,
} from "@/lib/r2";
import { getOwnedVault, isUuid } from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";

type Context = { params: Promise<{ id: string; bookingId: string }> };

const ACCEPTED_VAULT_MIME_TYPES = new Map<VaultAllowedMimeType, string>([
  ["application/pdf", "pdf"],
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
]);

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

  let input: {
    contentType?: unknown;
    fileSize?: unknown;
    filename?: unknown;
  };
  try {
    input = (await request.json()) as {
      contentType?: unknown;
      fileSize?: unknown;
      filename?: unknown;
    };
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const contentType =
    typeof input.contentType === "string"
      ? (input.contentType.trim().toLowerCase() as VaultAllowedMimeType)
      : null;
  const extension = contentType
    ? ACCEPTED_VAULT_MIME_TYPES.get(contentType)
    : undefined;

  if (!contentType || !extension) {
    return NextResponse.json(
      { error: "Only PDF, JPEG, PNG, and WebP files are supported." },
      { status: 415 },
    );
  }

  const fileSize = Number(input.fileSize);
  if (
    !Number.isSafeInteger(fileSize) ||
    fileSize <= 0 ||
    fileSize > MAX_VAULT_FILE_SIZE_BYTES
  ) {
    return NextResponse.json(
      {
        error: `Files must be ${formatBytes(MAX_VAULT_FILE_SIZE_BYTES)} or smaller.`,
      },
      { status: 413 },
    );
  }

  const { count: attachmentCount, error: countError } = await supabase
    .from("vault_attachments")
    .select("id", { count: "exact", head: true })
    .eq("booking_id", booking.id)
    .eq("owner_id", user.id);

  if (countError) {
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]/attachments/presign", countError, "Request failed. Please try again.", 500);
  }
  if ((attachmentCount ?? 0) >= MAX_VAULT_ATTACHMENTS_PER_BOOKING) {
    return NextResponse.json(
      {
        error: `Each booking can hold up to ${MAX_VAULT_ATTACHMENTS_PER_BOOKING} files.`,
      },
      { status: 403 },
    );
  }

  let totalStorageBytes = 0;
  try {
    totalStorageBytes = (await getUserQuotaUsage(supabase)).totalStorageBytes;
  } catch (error) {
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]/attachments/presign", error, "Unable to load storage quota.", 500);
  }

  if (totalStorageBytes + fileSize > MAX_STORAGE_BYTES_PER_USER) {
    return NextResponse.json(
      {
        error: `Your account has reached the Friends Beta ${formatBytes(MAX_STORAGE_BYTES_PER_USER)} storage limit.`,
      },
      { status: 403 },
    );
  }

  const r2Key = `vault/${vault.id}/${booking.id}/${randomUUID()}.${extension}`;
  const uploadUrl = await generateVaultPresignedPutUrl(r2Key, contentType);

  return NextResponse.json({ uploadUrl, r2Key });
}
