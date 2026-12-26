import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  generateVaultInboundToken,
  getOwnedVault,
} from "@/lib/vault";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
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

  let body: { action?: string; enabled?: boolean };
  try {
    body = (await request.json()) as { action?: string; enabled?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const updates: {
    inbound_email_token?: string;
    inbound_email_enabled?: boolean;
    updated_at: string;
  } = {
    updated_at: new Date().toISOString(),
  };

  if (body.action === "resetToken") {
    updates.inbound_email_token = generateVaultInboundToken();
    updates.inbound_email_enabled = true;
  } else if (typeof body.enabled === "boolean") {
    updates.inbound_email_enabled = body.enabled;
  } else {
    return NextResponse.json(
      { error: "Specify action: 'resetToken' or enabled: boolean." },
      { status: 400 },
    );
  }

  const { data: updated, error } = await supabase
    .from("trip_vaults")
    .update(updates)
    .eq("id", vault.id)
    .eq("owner_id", user.id)
    .select("inbound_email_token, inbound_email_enabled")
    .single();

  if (error || !updated) {
    return apiErrorResponse("api/vault/[id]/inbound", error, "Unable to update email forwarding settings.", 400);
  }

  return NextResponse.json({
    inbound_email_token: updated.inbound_email_token,
    inbound_email_enabled: updated.inbound_email_enabled,
  });
}
