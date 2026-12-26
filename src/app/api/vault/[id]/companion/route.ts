import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { generateVaultShareToken, getOwnedVault } from "@/lib/vault";
import {
  hashCompanionPin,
  isValidCompanionPin,
} from "@/lib/vaultCompanionAuth";
import { createClient } from "@/lib/supabase/server";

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

  let input: Record<string, unknown>;
  try {
    input = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request body." }, { status: 400 });
  }

  const action = typeof input.action === "string" ? input.action : "";

  let nextEnabled = vault.companion_enabled;
  let pinHash: string | null = null;
  let pinSalt: string | null = null;
  let nextShareToken: string | null = null;

  if (action === "enableWithPin" || action === "changePin") {
    if (!isValidCompanionPin(input.pin)) {
      return NextResponse.json(
        { error: "PIN must contain 4 to 8 digits." },
        { status: 400 },
      );
    }
    ({ pinHash, pinSalt } = hashCompanionPin(input.pin));
    nextEnabled = true;
  } else if (action === "disable") {
    nextEnabled = false;
  } else if (action === "resetLink") {
    nextShareToken = generateVaultShareToken();
  } else {
    return NextResponse.json(
      { error: "Unsupported companion action." },
      { status: 400 },
    );
  }

  const { data, error } = await supabase.rpc("owner_set_vault_companion", {
    p_vault_id: vault.id,
    p_companion_enabled: nextEnabled,
    p_pin_hash: pinHash,
    p_pin_salt: pinSalt,
    p_share_token: nextShareToken,
  });

  if (error) {
    console.error("Unable to update vault companion access:", error);
    return apiErrorResponse("api/vault/[id]/companion", error, "Unable to save companion access.", 500);
  }

  const status = data?.[0];
  if (!status) {
    return NextResponse.json(
      { error: "Unable to update companion access." },
      { status: 500 },
    );
  }

  // Never return pin_hash, pin_salt, or pin_version to browser clients
  return NextResponse.json({
    companion_enabled: status.companion_enabled,
    share_token: status.share_token,
  });
}
