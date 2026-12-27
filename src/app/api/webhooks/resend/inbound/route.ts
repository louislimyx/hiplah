import { createHash, randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import {
  MAX_STORAGE_BYTES_PER_USER,
  MAX_VAULT_ATTACHMENTS_PER_BOOKING,
  MAX_VAULT_FILE_SIZE_BYTES,
} from "@/lib/quotas";
import {
  deleteVaultR2ObjectsInBatches,
  detectVaultMagicMimeType,
  putVaultObjectBuffer,
  type VaultAllowedMimeType,
} from "@/lib/r2";
import { createServiceClient } from "@/lib/supabase/service";
import {
  deriveBookingTitleFromSubject,
  extractCleanEmailText,
  extractInboundBookingHints,
  extractVaultInboundTokens,
  inferVaultCategoryFromEmail,
  sanitizeInboundEmailHtml,
  verifyResendWebhookSignature,
} from "@/lib/vaultEmailSanitizer";

const ATTACHMENT_FETCH_CONCURRENCY = 3;
const ATTACHMENT_FETCH_TIMEOUT_MS = 15_000;
const MAX_ATTACHMENTS_TO_INSPECT = MAX_VAULT_ATTACHMENTS_PER_BOOKING * 3;
const MAX_INBOUND_EMAILS_PER_VAULT_PER_DAY = 25;
const INBOUND_DAILY_WINDOW_SECONDS = 24 * 60 * 60;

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

type DownloadedAttachment = {
  att: ResendReceivedAttachment;
  buffer: Buffer;
  mimeType: VaultAllowedMimeType;
};

function toStringList(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) {
    return value.filter((v): v is string => typeof v === "string");
  }
  return [];
}

function sanitizeFilename(
  raw: string | undefined,
  mime: VaultAllowedMimeType,
): string {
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

function isSafeHttpsUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    if (
      !host ||
      host === "localhost" ||
      host === "0.0.0.0" ||
      host === "::1" ||
      host.endsWith(".local") ||
      host.startsWith("127.") ||
      host.startsWith("10.") ||
      host.startsWith("169.254.") ||
      host.startsWith("192.168.") ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(host)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

async function downloadAttachmentWithCap(
  att: ResendReceivedAttachment,
  maxBytes: number,
): Promise<DownloadedAttachment | null> {
  if (!att.download_url || !isSafeHttpsUrl(att.download_url)) {
    return null;
  }
  if (typeof att.size === "number" && att.size > maxBytes) {
    return null;
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    ATTACHMENT_FETCH_TIMEOUT_MS,
  );

  try {
    const dlRes = await fetch(att.download_url, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!dlRes.ok) return null;
    if (dlRes.url && !isSafeHttpsUrl(dlRes.url)) return null;

    const contentLengthHeader = dlRes.headers.get("content-length");
    if (contentLengthHeader) {
      const declaredSize = Number(contentLengthHeader);
      if (Number.isFinite(declaredSize) && declaredSize > maxBytes) {
        return null;
      }
    }

    if (!dlRes.body) return null;
    const reader = dlRes.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => {});
        return null;
      }
      chunks.push(value);
    }

    if (totalBytes === 0) return null;
    const buffer = Buffer.concat(chunks, totalBytes);
    const detectedMime = detectVaultMagicMimeType(buffer.subarray(0, 16));
    if (!detectedMime) {
      // Silently skip unsupported files (.vcf, .p7s, HTML, SVG, etc.)
      return null;
    }
    if (isLikelyTinySpacerImage(buffer.length, att.filename, detectedMime)) {
      return null;
    }

    return { att, buffer, mimeType: detectedMime };
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

async function mapWithConcurrency<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results = new Array<R>(items.length);
  let nextIndex = 0;

  async function runWorker() {
    while (nextIndex < items.length) {
      const current = nextIndex;
      nextIndex += 1;
      results[current] = await worker(items[current]);
    }
  }

  const workerCount = Math.min(concurrency, items.length);
  await Promise.all(Array.from({ length: workerCount }, () => runWorker()));
  return results;
}

/**
 * Computes total storage used (photos + vault attachments) for `ownerId` via the
 * `service_role`-only `get_owner_storage_bytes` RPC (mirrors `get_user_quota_usage()`).
 */
async function fetchOwnerStorageUsedBytes(
  service: ReturnType<typeof createServiceClient>,
  ownerId: string,
): Promise<number> {
  const { data, error } = await service.rpc("get_owner_storage_bytes", {
    p_owner_id: ownerId,
  });
  if (error) {
    console.error("[resend/inbound] Failed to compute owner storage:", error);
    return MAX_STORAGE_BYTES_PER_USER;
  }
  return Number(data ?? 0);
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
    (typeof event.data.message_id === "string" &&
      event.data.message_id.trim()) ||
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

  // Per-vault daily inbound cap (25 emails / rolling 24h) to block spam/abuse
  // without triggering infinite Resend webhook retry storms.
  const { data: rateLimitRows, error: rateLimitError } = await service.rpc(
    "consume_rate_limit",
    {
      p_bucket: `vault_inbound_daily:${vaultRow.id}`,
      p_limit: MAX_INBOUND_EMAILS_PER_VAULT_PER_DAY,
      p_window_seconds: INBOUND_DAILY_WINDOW_SECONDS,
    },
  );
  if (!rateLimitError && rateLimitRows?.[0] && !rateLimitRows[0].allowed) {
    console.warn(
      `[resend/inbound] Daily inbound cap exceeded for vault ${vaultRow.id}`,
    );
    return NextResponse.json({ ignored: true, rateLimited: true });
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
  const fromAddress =
    (receivedEmail?.from ?? event.data.from ?? "").slice(0, 320) || null;
  const receivedAt =
    receivedEmail?.created_at ??
    event.data.created_at ??
    event.created_at ??
    new Date().toISOString();

  const rawHtml = receivedEmail?.html ?? "";
  const cleanTextBody = extractCleanEmailText(receivedEmail?.text, rawHtml);
  const title = deriveBookingTitleFromSubject(subject);
  const category = inferVaultCategoryFromEmail(subject, cleanTextBody);
  const bookingHints = extractInboundBookingHints(subject, cleanTextBody);

  // Download, magic-byte validate, and prepare up to 5 attachments in parallel (concurrency cap 3)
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
    const candidates = receivedAttachments.slice(0, MAX_ATTACHMENTS_TO_INSPECT);
    const [usedStorageInitial, downloadedResults] = await Promise.all([
      fetchOwnerStorageUsedBytes(service, vaultRow.owner_id),
      mapWithConcurrency(candidates, ATTACHMENT_FETCH_CONCURRENCY, (att) =>
        downloadAttachmentWithCap(att, MAX_VAULT_FILE_SIZE_BYTES),
      ),
    ]);

    let usedStorageBytes = usedStorageInitial;

    for (const item of downloadedResults) {
      if (!item) continue;
      if (preparedAttachments.length >= MAX_VAULT_ATTACHMENTS_PER_BOOKING) {
        break;
      }
      if (usedStorageBytes + item.buffer.length > MAX_STORAGE_BYTES_PER_USER) {
        // Respect unified 500 MB owner quota
        continue;
      }

      const filename = sanitizeFilename(item.att.filename, item.mimeType);
      const fileHash = createHash("sha256").update(item.buffer).digest("hex");
      const attId = randomUUID();
      const ext = filename.includes(".")
        ? filename.slice(filename.lastIndexOf(".")).toLowerCase()
        : "";
      const r2Key = `vault/${vaultRow.owner_id}/${vaultRow.id}/${attId}${ext}`;

      preparedAttachments.push({
        r2Key,
        originalFilename: filename,
        mimeType: item.mimeType,
        buffer: item.buffer,
        fileHash,
        isPrimary: preparedAttachments.length === 0,
      });
      usedStorageBytes += item.buffer.length;

      if (item.att.content_id) {
        const cidKey = item.att.content_id
          .replace(/^<|>$/g, "")
          .trim()
          .toLowerCase();
        if (cidKey) savedCidMap.set(cidKey, filename);
      }
    }
  }

  // Upload all attachments to R2 BEFORE inserting the booking so a transient R2
  // failure returns 502 for Resend retry instead of persisting a partial booking.
  const uploadedR2Keys: string[] = [];
  if (preparedAttachments.length > 0) {
    try {
      await mapWithConcurrency(
        preparedAttachments,
        ATTACHMENT_FETCH_CONCURRENCY,
        async (item) => {
          await putVaultObjectBuffer(item.r2Key, item.buffer, item.mimeType);
          uploadedR2Keys.push(item.r2Key);
        },
      );
    } catch (uploadError) {
      console.error("[resend/inbound] R2 attachment upload failed:", uploadError);
      if (uploadedR2Keys.length > 0) {
        await deleteVaultR2ObjectsInBatches(uploadedR2Keys).catch(() => {});
      }
      return NextResponse.json(
        { error: "Unable to store email attachments." },
        { status: 502 },
      );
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
      confirmation_code: bookingHints.confirmationCode,
      details_json: bookingHints.flightNumber
        ? { flight_number: bookingHints.flightNumber }
        : {},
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
    if (uploadedR2Keys.length > 0) {
      await deleteVaultR2ObjectsInBatches(uploadedR2Keys).catch(() => {});
    }
    // Handle race-condition duplicate gracefully
    if (insertError.code === "23505") {
      return NextResponse.json({ duplicate: true });
    }
    console.error("[resend/inbound] Failed to insert booking:", insertError);
    return NextResponse.json(
      { error: "Unable to save forwarded email." },
      { status: 500 },
    );
  }

  let savedAttachmentsCount = 0;
  if (preparedAttachments.length > 0) {
    const attachmentRows = preparedAttachments.map((item) => ({
      vault_id: vaultRow.id,
      booking_id: createdBooking.id,
      owner_id: vaultRow.owner_id,
      r2_key: item.r2Key,
      original_filename: item.originalFilename,
      mime_type: item.mimeType,
      file_size_bytes: item.buffer.length,
      file_hash: item.fileHash,
      is_primary: item.isPrimary,
    }));

    const { error: attErr } = await service
      .from("vault_attachments")
      .insert(attachmentRows);

    if (attErr) {
      console.error("[resend/inbound] Failed to insert vault_attachments:", attErr);
      // Roll back the booking and R2 objects so Resend retries cleanly
      await service.from("vault_bookings").delete().eq("id", createdBooking.id);
      if (uploadedR2Keys.length > 0) {
        await deleteVaultR2ObjectsInBatches(uploadedR2Keys).catch(() => {});
      }
      return NextResponse.json(
        { error: "Unable to save email attachments." },
        { status: 500 },
      );
    }
    savedAttachmentsCount = attachmentRows.length;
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
