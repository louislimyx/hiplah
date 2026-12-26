import { apiErrorResponse } from "@/lib/apiError";
import { connection } from "next/server";
import { NextResponse } from "next/server";
import { getVaultObjectStream } from "@/lib/r2";
import { isUuid } from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";

type Context = { params: Promise<{ attachmentId: string }> };

function safeDispositionFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, "_").slice(0, 140) || "booking-file";
}

export async function GET(request: Request, context: Context) {
  await connection();

  const { attachmentId } = await context.params;
  if (!isUuid(attachmentId)) {
    return NextResponse.json({ error: "Invalid attachment ID." }, { status: 400 });
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { data: attachment, error } = await supabase
    .from("vault_attachments")
    .select("id, r2_key, original_filename, mime_type, file_size_bytes")
    .eq("id", attachmentId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (error) {
    return apiErrorResponse("api/vault/attachments/[attachmentId]/file", error, "Request failed. Please try again.", 500);
  }
  if (!attachment) {
    return NextResponse.json({ error: "Attachment not found." }, { status: 404 });
  }

  const url = new URL(request.url);
  const asDownload = url.searchParams.get("download") === "1";
  const filename = safeDispositionFilename(attachment.original_filename);

  let streamResult;
  try {
    streamResult = await getVaultObjectStream(attachment.r2_key);
  } catch {
    return NextResponse.json(
      { error: "Unable to read attachment from storage." },
      { status: 404 },
    );
  }

  // Inline PDF compatibility: omit `sandbox` for application/pdf so Chrome & Safari
  // built-in PDF viewers render reliably, while keeping strict magic-byte validation
  // on upload, nosniff, private no-store, and locked-down CSP directives.
  const cspHeader =
    attachment.mime_type === "application/pdf"
      ? "default-src 'none'; frame-ancestors 'self'; object-src 'self'"
      : "default-src 'none'; sandbox";

  const headers = new Headers({
    "Content-Type": attachment.mime_type,
    "Content-Disposition": `${asDownload ? "attachment" : "inline"}; filename="${filename}"`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": cspHeader,
    "Referrer-Policy": "no-referrer",
  });

  if (streamResult.contentLength) {
    headers.set("Content-Length", String(streamResult.contentLength));
  }

  return new Response(streamResult.stream, {
    status: 200,
    headers,
  });
}
