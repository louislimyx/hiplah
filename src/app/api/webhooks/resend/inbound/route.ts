import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  MAX_STORAGE_BYTES_PER_USER,
  MAX_VAULT_ATTACHMENTS_PER_BOOKING,
  MAX_VAULT_FILE_SIZE_BYTES,
} from "@/lib/quotas";
import {
  detectVaultMagicMimeType,
  putVaultObjectBuffer,
  type VaultAllowedMimeType,
} from "@/lib/r2";
import { createServiceClient } from "@/lib/supabase/service";
import {
  deriveBookingTitleFromSubject,
  extractCleanEmailText,
  extractVaultInboundTokens,
  inferVaultCategoryFromEmail,
  sanitizeInboundEmailHtml,
  verifyResendWebhookSignature,
} from "@/lib/vaultEmailSanitizer";

type ResendWebhookEvent = {
  type?: string;
  created_at?: string;
  data?: {
    email_id?: string;
    created_at?: string;
    from?: string;
    to?: string[] | string;
    cc?: string[] | string;
    subject?: string;
    message_id?: string;
    received_for?: string[] | string;
  };
};

type ResendReceivedEmail = {
  id?: string;
  to?: string[];
  from?: string;
  created_at?: string;
  subject?: string;
  html?: string | null;
  text?: string | null;
  message_id?: string | null;
};

type ResendReceivedAttachment = {
  id?: string;
  filename?: string;
  content_type?: string;
  content_disposition?: string;
  content_id?: string | null;
  size?: number;
  download_url?: string;
};

function toStringList(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === "string");
  }
  return [];
}

function sanitizeFilename(raw: string | undefined, mime: VaultAllowedMimeType): string {
  const extByMime: Record<VaultAllowedMimeType, string> = {
    "application/pdf": ".pdf",
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
  };
  const fallback = `attachment${extByMime[mime]}`;
  if (!raw || !raw.trim()) return fallback;
  const base = raw
    .trim()
    .replace(/[/\\:*?"<>|]+/g, "_")
    .replace(/\s+/g, " ")
    .slice(0, 120);
  return base || fallback;
}

function isLikelyTinySpacerImage(
  sizeBytes: number,
  filename: string | undefined,
  mime: VaultAllowedMimeType,
): boolean {
  if (mime === "application/pdf") return false;
  if (sizeBytes >= 2048) return false;
  const lower = (filename ?? "").toLowerCase();
  // Keep tiny images ONLY if explicitly named like a QR/barcode/ticket
  if (/(qr|barcode|ticket|pass|boarding|voucher)/i.test(lower)) {
    return false;
  }
  return true;
}

async function fetchOwnerStorageUsedBytes(
  service: ReturnType<typeof createServiceClient>,
  ownerId: string,
): Promise<number> {
  const [{ data: photoChapters }, { data: vaultAtts }] = await Promise.all([
    service
      .from("chapters")
      .select("id")
      .eq("owner_id", ownerId),
    service
      .from("vault_attachments")
      .select("file_size_bytes")
      .eq("owner_id", ownerId),
  ]);

  let total = (vaultAtts ?? []).reduce(
    (sum, row) => sum + Number(row.file_size_bytes || 0),
    0,
  );

  const chapterIds = (photoChapters ?? []).map((c) => c.id);
  if (chapterIds.length > 0) {
    const { data: photos } = await service
      .from("photos")
      .select("file_size_bytes")
      .in("chapter_id", chapterIds);
    total += (photos ?? []).reduce(
      (sum, row) => sum + Number(row.file_size_bytes || 0),
      0,
    );
  }

  return total;
}

export async function POST(request: Request) {
  const webhookSecret = process.env.RESEND_WEBHOOK_SECRET?.trim();
  const resendApiKey = process.env.RESEND_API_KEY?.trim();

  if (!webhookSecret) {
    return NextResponse.json(
      { error: "Inbound webhook secret is not configured." },
      { status: 503 },
    );
  }

  const rawBody = await request.text();
  const verification = verifyResendWebhookSignature({
    rawBody,
    svixId: request.headers.get("svix-id"),
    svixTimestamp: request.headers.get("svix-timestamp"),
    svixSignature: request.headers.get("svix-signature"),
    secret: webhookSecret,
  });

  if (!verification.ok) {
    return NextResponse.json({ error: verification.reason }, { status: 401 });
  }

  let event: ResendWebhookEvent;
  try {
    event = JSON.parse(rawBody) as ResendWebhookEvent;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  if (event.type !== "email.received" || !event.data?.email_id) {
    return NextResponse.json({ ignored: true });
  }

  const emailId = event.data.email_id;
  const recipientAddresses = [
    ...toStringList(event.data.to),
    ...toStringList(event.data.received_for),
    ...toStringList(event.data.cc),
  ];
  const candidateTokens = extractVaultInboundTokens(recipientAddresses);
  if (candidateTokens.length === 0) {
    return NextResponse.json({ ignored: true });
  }

  const service = createServiceClient();

  const { data: vaultRow, error: vaultLookupError } = await service
    .from("trip_vaults")
    .select("id, owner_id, inbound_email_token, inbound_email_enabled")
    .in("inbound_email_token", candidateTokens)
    .limit(1)
    .maybeSingle();

  if (vaultLookupError || !vaultRow || !vaultRow.inbound_email_enabled) {
    // Always return 200 to avoid leaking token validity or triggering Resend retry storms
    return NextResponse.json({ ignored: true });
  }

  const messageId =
    (typeof event.data.message_id === "string" && event.data.message_id.trim()) ||
    emailId;

  // Idempotency check
  const { data: existingBooking } = await service
    .from("vault_bookings")
    .select("id")
    .eq("vault_id", vaultRow.id)
    .eq("source_email_message_id", messageId)
    .maybeSingle();

  if (existingBooking) {
    return NextResponse.json({ duplicate: true, bookingId: existingBooking.id });
  }

  // Fetch full email body + attachments from Resend Receiving API
  let receivedEmail: ResendReceivedEmail | null = null;
  let receivedAttachments: ResendReceivedAttachment[] = [];

  if (resendApiKey) {
    const authHeaders = {
      Authorization: `Bearer ${resendApiKey}`,
      Accept: "application/json",
    };

    try {
      const emailRes = await fetch(
        `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}`,
        { headers: authHeaders, cache: "no-store" },
      );
      if (emailRes.ok) {
        receivedEmail = (await emailRes.json()) as ResendReceivedEmail;
      }
    } catch {
      // Proceed with webhook metadata fallback if body fetch transiently fails
    }

    try {
      const attRes = await fetch(
        `https://api.resend.com/emails/receiving/${encodeURIComponent(emailId)}/attachments`,
        { headers: authHeaders, cache: "no-store" },
      );
      if (attRes.ok) {
        const attPayload = (await attRes.json()) as
          | { data?: ResendReceivedAttachment[] }
          | ResendReceivedAttachment[];
        receivedAttachments = Array.isArray(attPayload)
          ? attPayload
          : Array.isArray(attPayload?.data)
            ? attPayload.data
            : [];
      }
    } catch {
      // Proceed without attachments on transient list error
    }
  }

  const subject =
    receivedEmail?.subject ?? event.data.subject ?? "Forwarded confirmation";
  const fromAddress = (receivedEmail?.from ?? event.data.from ?? "").slice(0, 320) || null;
  const receivedAt =
    receivedEmail?.created_at ??
    event.data.created_at ??
    event.created_at ??
    new Date().toISOString();

  const rawHtml = receivedEmail?.html ?? "";
  const cleanTextBody = extractCleanEmailText(receivedEmail?.text, rawHtml);
  const title = deriveBookingTitleFromSubject(subject);
  const category = inferVaultCategoryFromEmail(subject, cleanTextBody);

  // Download, magic-byte validate, and prepare up to 5 attachments within quota
  const savedCidMap = new Map<string, string>();
  const preparedAttachments: {
    r2Key: string;
    originalFilename: string;
    mimeType: VaultAllowedMimeType;
    buffer: Buffer;
    fileHash: string;
    isPrimary: boolean;
  }[] = [];

  if (receivedAttachments.length > 0) {
    let usedStorageBytes = await fetchOwnerStorageUsedBytes(
      service,
      vaultRow.owner_id,
    );

    for (const att of receivedAttachments) {
      if (preparedAttachments.length >= MAX_VAULT_ATTACHMENTS_PER_BOOKING) {
        break;
      }
      if (!att.download_url) continue;
      if (typeof att.size === "number" && att.size > MAX_VAULT_FILE_SIZE_BYTES) {
        continue;
      }

      try {
        const dlRes = await fetch(att.download_url, { cache: "no-store" });
        if (!dlRes.ok) continue;
        const arrayBuf = await dlRes.arrayBuffer();
        const buffer = Buffer.from(arrayBuf);
        if (buffer.length === 0 || buffer.length > MAX_VAULT_FILE_SIZE_BYTES) {
          continue;
        }

        const detectedMime = detectVaultMagicMimeType(buffer.subarray(0, 16));
        if (!detectedMime) {
          // Silently skip unsupported files (.vcf, .p7s, HTML, SVG, etc.)
          continue;
        }

        if (isLikelyTinySpacerImage(buffer.length, att.filename, detectedMime)) {
          continue;
        }

        if (usedStorageBytes + buffer.length > MAX_STORAGE_BYTES_PER_USER) {
          // Respect unified 500 MB owner quota
          continue;
        }

        const filename = sanitizeFilename(att.filename, detectedMime);
        const fileHash = createHash("sha256").update(buffer).digest("hex");
        const attId = randomUUID();
        const ext = filename.includes(".")
          ? filename.slice(filename.lastIndexOf(".")).toLowerCase()
          : "";
        const r2Key = `vault/${vaultRow.owner_id}/${vaultRow.id}/${attId}${ext}`;

        preparedAttachments.push({
          r2Key,
          originalFilename: filename,
          mimeType: detectedMime,
          buffer,
          fileHash,
          isPrimary: preparedAttachments.length === 0,
        });
        usedStorageBytes += buffer.length;

        if (att.content_id) {
          const cidKey = att.content_id.replace(/^<|>$/g, "").trim().toLowerCase();
          if (cidKey) savedCidMap.set(cidKey, filename);
        }
      } catch {
        // Skip failed individual attachment without aborting email ingestion
      }
    }
  }

  const sanitizedHtml = rawHtml
    ? sanitizeInboundEmailHtml(rawHtml, savedCidMap)
    : null;

  const { data: createdBooking, error: insertError } = await service
    .from("vault_bookings")
    .insert({
      vault_id: vaultRow.id,
      category,
      status: "pending",
      visibility: "personal",
      title,
      start_at: receivedAt,
      all_day: false,
      source: "email_forward",
      source_type: "email_inbound",
      source_ref: messageId,
      needs_review: true,
      source_email_message_id: messageId,
      source_email_from: fromAddress,
      source_email_subject: subject.slice(0, 300),
      source_email_received_at: receivedAt,
      email_text_body: cleanTextBody || null,
      email_html_snapshot: sanitizedHtml || null,
    })
    .select("id")
    .single();

  if (insertError) {
    // Handle race-condition duplicate gracefully
    if (insertError.code === "23505") {
      return NextResponse.json({ duplicate: true });
    }
    return NextResponse.json(
      { error: "Unable to save forwarded email." },
      { status: 500 },
    );
  }

  let savedAttachmentsCount = 0;
  for (const item of preparedAttachments) {
    try {
      await putVaultObjectBuffer(item.r2Key, item.buffer, item.mimeType);
      const { error: attErr } = await service.from("vault_attachments").insert({
        vault_id: vaultRow.id,
        booking_id: createdBooking.id,
        owner_id: vaultRow.owner_id,
        r2_key: item.r2Key,
        original_filename: item.originalFilename,
        mime_type: item.mimeType,
        file_size_bytes: item.buffer.length,
        file_hash: item.fileHash,
        is_primary: item.isPrimary,
      });
      if (!attErr) {
        savedAttachmentsCount += 1;
      }
    } catch {
      // Continue saving remaining attachments
    }
  }

  await service
    .from("trip_vaults")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", vaultRow.id);

  return NextResponse.json({
    ok: true,
    bookingId: createdBooking.id,
    attachmentsSaved: savedAttachmentsCount,
  });
}
