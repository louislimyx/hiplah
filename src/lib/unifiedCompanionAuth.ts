import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import {
  clearCompanionFailures,
  COMPANION_COOKIE_OPTIONS,
  delayFailedPinCheck,
  hashCompanionPin,
  isCompanionThrottled,
  isValidCompanionPin,
  recordCompanionFailure,
  verifyCompanionPin,
} from "@/lib/planCompanionAuth";
import { parseFxRatesMap } from "@/lib/finance";
import {
  computeBalancesAndSettlements,
  type MemberBalance,
  type SuggestedSettlement,
} from "@/lib/financeMath";
import { getClientIp } from "@/lib/rate-limit";
import { createServiceClient } from "@/lib/supabase/service";
import { sanitizeVaultDetailsJson } from "@/lib/vault";
import type {
  ExpenseEntry,
  ExpenseTrackerMember,
} from "@/lib/finance-types";
import type { Plan, PlanDay, PlanStop } from "@/lib/plan-types";
import type { VaultBooking } from "@/lib/vault-types";

export {
  clearCompanionFailures,
  COMPANION_COOKIE_OPTIONS,
  delayFailedPinCheck,
  hashCompanionPin,
  isCompanionThrottled,
  isValidCompanionPin,
  recordCompanionFailure,
  verifyCompanionPin,
};

export type UnifiedCompanionAuth = {
  link_id: string;
  title: string;
  is_enabled: boolean;
  pin_hash: string | null;
  pin_salt: string | null;
  pin_version: number;
  share_plan: boolean;
  share_finance: boolean;
  share_vault: boolean;
};

export type UnifiedCompanionSession = {
  linkId: string;
  pinVersion: number;
  exp: number;
};

export type UnifiedCompanionTripData = {
  link_id: string;
  title: string;
  country: string | null;
  countries: string[];
  start_date: string | null;
  end_date: string | null;
  share_plan: boolean;
  share_finance: boolean;
  share_vault: boolean;
  journal: { title: string; share_token: string; countries?: string[] } | null;
  plan: {
    plan: Pick<
      Plan,
      "id" | "title" | "country" | "start_date" | "end_date"
    > & { linked_chapter: null };
    days: PlanDay[];
    stops: PlanStop[];
  } | null;
  finance: {
    tracker: {
      id: string;
      title: string;
      base_currency: string;
      fx_rates: Record<string, number>;
      updated_at: string;
    };
    members: ExpenseTrackerMember[];
    entries: ExpenseEntry[];
    balances: MemberBalance[];
    settlements: Array<
      SuggestedSettlement & { fromName: string; toName: string }
    >;
    total_spent_minor: number;
  } | null;
  vault: {
    vault: {
      id: string;
      title: string;
      country: string | null;
      start_date: string | null;
      end_date: string | null;
      updated_at: string;
    };
    bookings: VaultBooking[];
  } | null;
};

export function unifiedCompanionCookieName(linkId: string) {
  return `hiplah_trip_companion_${linkId.replaceAll("-", "").slice(0, 12)}`;
}

export function unifiedThrottleKey(request: Request, token: string) {
  return `trip_companion_pin:${getClientIp(request)}:${token}`;
}

function unifiedSignature(payload: string, auth: UnifiedCompanionAuth) {
  if (!auth.pin_hash || !auth.pin_salt) return "";
  return createHmac("sha256", `${auth.pin_hash}:${auth.pin_salt}`)
    .update(payload)
    .digest("base64url");
}

export function signUnifiedCompanionSession(
  session: UnifiedCompanionSession,
  auth: UnifiedCompanionAuth,
) {
  const payload = Buffer.from(JSON.stringify(session), "utf8").toString(
    "base64url",
  );
  const signature = unifiedSignature(payload, auth);
  return `${payload}.${signature}`;
}

export function verifyUnifiedCompanionSession(
  value: string | undefined,
  auth: UnifiedCompanionAuth,
): UnifiedCompanionSession | null {
  if (!value || !auth.is_enabled || !auth.pin_hash || !auth.pin_salt) {
    return null;
  }
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) return null;

  const expected = unifiedSignature(payload, auth);
  const actualBuf = Buffer.from(signature, "utf8");
  const expectedBuf = Buffer.from(expected, "utf8");
  if (
    actualBuf.length !== expectedBuf.length ||
    !timingSafeEqual(actualBuf, expectedBuf)
  ) {
    return null;
  }

  try {
    const session = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as Partial<UnifiedCompanionSession>;
    if (
      session.linkId !== auth.link_id ||
      session.pinVersion !== auth.pin_version ||
      typeof session.exp !== "number" ||
      session.exp <= Date.now()
    ) {
      return null;
    }
    return session as UnifiedCompanionSession;
  } catch {
    return null;
  }
}

export async function loadUnifiedCompanionAuth(
  token: string,
): Promise<UnifiedCompanionAuth | null> {
  if (!token || token.length < 8 || token.length > 128) return null;
  const service = createServiceClient();
  const { data, error } = await service.rpc("get_unified_companion_auth", {
    p_token: token,
  });
  if (error || !Array.isArray(data) || data.length === 0) return null;
  return data[0] as UnifiedCompanionAuth;
}

export async function loadUnifiedCompanionTrip(
  token: string,
): Promise<UnifiedCompanionTripData | null> {
  if (!token || token.length < 8 || token.length > 128) return null;
  const service = createServiceClient();
  const { data, error } = await service.rpc("get_unified_companion_trip", {
    p_token: token,
  });
  if (error || !data || typeof data !== "object") return null;

  const raw = data as {
    link_id: string;
    title: string;
    country: string | null;
    countries?: string[] | null;
    start_date: string | null;
    end_date: string | null;
    share_plan: boolean;
    share_finance: boolean;
    share_vault: boolean;
    journal: { title: string; share_token: string; countries?: string[] } | null;
    plan: {
      plan: Pick<Plan, "id" | "title" | "country" | "start_date" | "end_date">;
      days: PlanDay[];
      stops: PlanStop[];
    } | null;
    finance: {
      tracker: {
        id: string;
        title: string;
        base_currency: string;
        fx_rates: unknown;
        updated_at: string;
      };
      members: ExpenseTrackerMember[];
      entries: ExpenseEntry[];
    } | null;
    vault: {
      vault: {
        id: string;
        title: string;
        country: string | null;
        start_date: string | null;
        end_date: string | null;
        updated_at: string;
      };
      bookings: VaultBooking[];
    } | null;
  };

  let finance: UnifiedCompanionTripData["finance"] = null;
  if (raw.share_finance && raw.finance) {
    const members = raw.finance.members ?? [];
    const entries = raw.finance.entries ?? [];
    const nameById = new Map(members.map((m) => [m.id, m.name]));
    const { balances, settlements: rawSettlements } =
      computeBalancesAndSettlements(
        members.map((m) => m.id),
        entries.map((e) => ({
          entry_type: e.entry_type,
          paid_by_member_id: e.paid_by_member_id,
          base_amount_minor: e.base_amount_minor,
          splits: e.splits.map((s) => ({
            member_id: s.member_id,
            base_amount_minor: s.base_amount_minor,
          })),
        })),
      );
    const settlements = rawSettlements.map((s) => ({
      ...s,
      fromName: nameById.get(s.fromMemberId) ?? "Member",
      toName: nameById.get(s.toMemberId) ?? "Member",
    }));
    const total_spent_minor = entries
      .filter((e) => e.entry_type === "expense")
      .reduce((sum, e) => sum + e.base_amount_minor, 0);

    finance = {
      tracker: {
        ...raw.finance.tracker,
        fx_rates: parseFxRatesMap(raw.finance.tracker.fx_rates),
      },
      members,
      entries,
      balances,
      settlements,
      total_spent_minor,
    };
  }

  let vault: UnifiedCompanionTripData["vault"] = null;
  if (raw.share_vault && raw.vault) {
    vault = {
      vault: raw.vault.vault,
      bookings: (raw.vault.bookings ?? [])
        .filter((b) => b.visibility === "shared")
        .map((b) => ({
          ...b,
          details_json: sanitizeVaultDetailsJson(b.details_json),
        })),
    };
  }

  const plan: UnifiedCompanionTripData["plan"] =
    raw.share_plan && raw.plan
      ? {
          plan: { ...raw.plan.plan, linked_chapter: null },
          days: raw.plan.days ?? [],
          stops: raw.plan.stops ?? [],
        }
      : null;

  return {
    link_id: raw.link_id,
    title: raw.title,
    country: raw.country,
    countries: Array.isArray(raw.countries) ? raw.countries : [],
    start_date: raw.start_date,
    end_date: raw.end_date,
    share_plan: raw.share_plan,
    share_finance: raw.share_finance,
    share_vault: raw.share_vault,
    journal: raw.journal,
    plan,
    finance,
    vault,
  };
}
