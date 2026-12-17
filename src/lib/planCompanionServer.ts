import "server-only";

import { cookies } from "next/headers";
import type { PlanCompanionAuth } from "@/lib/planCompanionAuth";
import {
  companionCookieName,
  verifyCompanionSession,
} from "@/lib/planCompanionAuth";
import type { PlanDetail } from "@/lib/plan-types";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";

export async function getCompanionAuth(planToken: string) {
  const [supabase, serviceSupabase] = await Promise.all([
    createClient(),
    Promise.resolve(createServiceClient()),
  ]);
  const { data, error } = await serviceSupabase.rpc(
    "get_trip_plan_companion_auth",
    { p_share_token: planToken },
  );
  if (error) throw new Error(`Unable to load companion link: ${error.message}`);
  return {
    supabase,
    serviceSupabase,
    plan: (data?.[0] as PlanCompanionAuth | undefined) ?? null,
  };
}

export async function readCompanionDetail(
  serviceSupabase: ReturnType<typeof createServiceClient>,
  planId: string,
  allowOwner = false,
) {
  const { data, error } = await serviceSupabase.rpc(
    "get_trip_plan_companion_details",
    {
      p_plan_id: planId,
      p_allow_owner: allowOwner,
    },
  );
  if (error) throw new Error(`Unable to load plan: ${error.message}`);
  return data as unknown as PlanDetail | null;
}

export async function resolveCompanionAccess(planToken: string) {
  const loaded = await getCompanionAuth(planToken);
  if (!loaded.plan) return { ...loaded, session: null, isOwner: false };

  const {
    data: { user },
  } = await loaded.supabase.auth.getUser();
  const { data: ownedPlan } = user
    ? await loaded.supabase
        .from("trip_plans")
        .select("id")
        .eq("id", loaded.plan.id)
        .eq("owner_id", user.id)
        .maybeSingle()
    : { data: null };
  const isOwner = Boolean(ownedPlan);
  if (isOwner) {
    return { ...loaded, session: null, isOwner };
  }
  if (!loaded.plan.companion_enabled) {
    return { ...loaded, session: null, isOwner: false };
  }
  const cookieValue = (await cookies()).get(
    companionCookieName(loaded.plan.id),
  )?.value;
  return {
    ...loaded,
    session: verifyCompanionSession(cookieValue, loaded.plan),
    isOwner: false,
  };
}

export function companionUnauthorized(plan: PlanCompanionAuth) {
  if (!plan.companion_enabled) {
    return Response.json(
      { active: false, error: "This plan link is not active." },
      { status: 410 },
    );
  }
  return Response.json(
    { active: true, title: plan.title, error: "Unlock this plan to continue." },
    { status: 401 },
  );
}
