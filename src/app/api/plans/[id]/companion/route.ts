import {
  hashCompanionPin,
  isValidCompanionPin,
  type PlanCompanionAuth,
} from "@/lib/planCompanionAuth";
import { createShareToken, getOwnedPlan, readJson } from "@/lib/plans";
import { createServiceClient } from "@/lib/supabase/service";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const serviceSupabase = createServiceClient();
  const { data: authRows, error: authError } = await serviceSupabase.rpc(
    "get_trip_plan_companion_auth",
    { p_share_token: owned.plan.share_token ?? "" },
  );
  if (authError) {
    console.error("Unable to load companion PIN settings:", authError);
    return Response.json(
      { error: "Unable to load companion access settings." },
      { status: 500 },
    );
  }
  const auth = authRows?.[0] as PlanCompanionAuth | undefined;
  if (!auth) return Response.json({ error: "Plan not found." }, { status: 404 });

  let companionEnabled = auth.companion_enabled;
  if (input.enabled !== undefined) {
    if (typeof input.enabled !== "boolean") {
      return Response.json({ error: "Enabled must be true or false." }, { status: 400 });
    }
    companionEnabled = input.enabled;
  }

  let pinHash: string | null = null;
  let pinSalt: string | null = null;
  if (input.pin !== undefined) {
    if (!isValidCompanionPin(input.pin)) {
      return Response.json(
        { error: "PIN must contain 4 to 8 digits." },
        { status: 400 },
      );
    }
    ({ pinHash, pinSalt } = hashCompanionPin(input.pin));
  }
  if (
    companionEnabled &&
    !auth.pin_hash &&
    !pinHash
  ) {
    return Response.json(
      { error: "Set a PIN before enabling companion access." },
      { status: 409 },
    );
  }
  if (input.regenerateToken !== undefined && input.regenerateToken !== true) {
    return Response.json(
      { error: "regenerateToken must be true." },
      { status: 400 },
    );
  }

  const { data, error } = await owned.supabase.rpc(
    "owner_set_trip_plan_companion",
    {
      p_plan_id: owned.plan.id,
      p_companion_enabled: companionEnabled,
      p_pin_hash: pinHash,
      p_pin_salt: pinSalt,
      p_share_token:
        input.regenerateToken === true ? createShareToken() : null,
    },
  );
  if (error) {
    console.error("Unable to update companion access:", error);
    return Response.json(
      { error: "Unable to save companion access. Please try again." },
      { status: 500 },
    );
  }
  const status = data?.[0];
  if (!status) {
    return Response.json({ error: "Unable to update companion access." }, { status: 500 });
  }
  return Response.json(status);
}
