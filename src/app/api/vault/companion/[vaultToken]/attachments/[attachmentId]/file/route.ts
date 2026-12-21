import { connection } from "next/server";
import { NextResponse } from "next/server";
import { getVaultObjectStream } from "@/lib/r2";
import { createServiceClient } from "@/lib/supabase/service";
import { isUuid } from "@/lib/vault";
import { requireUnlockedVaultCompanion } from "@/lib/vaultCompanionAuth";

type Context = {
  params: Promise<{ vaultToken: string; attachmentId: string }>;
};

function safeDispositionFilename(name: string): string {
  return name.replace(/["\\\r\n]/g, "_").slice(0, 140) || "booking-file";
}

export async function GET(request: Request, context: Context) {
  await connection();
  const { vaultToken, attachmentId } = await context.params;

  if (!isUuid(attachmentId)) {
    return NextResponse.json({ error: "Invalid attachment ID." }, { status: 400 });
  }

  const check = await requireUnlockedVaultCompanion(vaultToken);
  if (check.response) return check.response;

  // Enforce visibility = 'shared' and vault_id match inside Postgres
  const service = createServiceClient();
  const { data, error } = await service.rpc("get_vault_companion_attachment", {
    p_vault_id: check.auth.vault_id,
    p_attachment_id: attachmentId,
  });

  if (error) {
    return NextResponse.json(
      { error: "Unable to verify attachment access." },
      { status: 500 },
    );
  }

  const attachment = data?.[0];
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
