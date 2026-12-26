import { apiErrorResponse } from "@/lib/apiError";
import { getOwnedTracker } from "@/lib/finance";
import {
  hashCompanionPin,
  isValidCompanionPin,
} from "@/lib/financeCompanionAuth";
import { createShareToken, readJson } from "@/lib/plans";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedTracker(id);
  if (owned.response) return owned.response;

  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const action = typeof input.action === "string" ? input.action : "";

  let nextEnabled = owned.tracker.companion_enabled;
  let pinHash: string | null = null;
  let pinSalt: string | null = null;
  let nextShareToken: string | null = null;

  if (action === "enableWithPin") {
    if (!isValidCompanionPin(input.pin)) {
      return Response.json(
        { error: "PIN must contain 4 to 8 digits." },
        { status: 400 },
      );
    }
    ({ pinHash, pinSalt } = hashCompanionPin(input.pin));
    nextEnabled = true;
  } else if (action === "changePin") {
    if (!isValidCompanionPin(input.pin)) {
      return Response.json(
        { error: "PIN must contain 4 to 8 digits." },
        { status: 400 },
      );
    }
    ({ pinHash, pinSalt } = hashCompanionPin(input.pin));
    nextEnabled = true;
  } else if (action === "disable") {
    nextEnabled = false;
  } else if (action === "resetLink") {
    nextShareToken = createShareToken();
  } else {
    return Response.json(
      { error: "Unsupported companion action." },
      { status: 400 },
    );
  }

  const { data, error } = await owned.supabase.rpc(
    "owner_set_finance_companion",
    {
      p_tracker_id: owned.tracker.id,
      p_companion_enabled: nextEnabled,
      p_pin_hash: pinHash,
      p_pin_salt: pinSalt,
      p_share_token: nextShareToken,
    },
  );

  if (error) {
    console.error("Unable to update finance companion access:", error);
    return apiErrorResponse("api/finance/[id]/companion", error, "Unable to save companion access.", 500);
  }

  const status = data?.[0];
  if (!status) {
    return Response.json(
      { error: "Unable to update companion access." },
      { status: 500 },
    );
  }

  // Never return pin_hash, pin_salt, or pin_version to browser clients
  return Response.json({
    companion_enabled: status.companion_enabled,
    share_token: status.share_token,
  });
}
