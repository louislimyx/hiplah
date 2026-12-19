import "server-only";

import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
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
import { createServiceClient } from "@/lib/supabase/service";
import {
  computeBalancesAndSettlements,
} from "@/lib/financeMath";
import { parseFxRatesMap } from "@/lib/finance";
import type {
  ExpenseEntry,
  ExpenseEntrySplit,
  ExpenseTrackerMember,
  FinanceCompanionDetail,
  FinancePlanDaySummary,
} from "@/lib/finance-types";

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

export type FinanceCompanionAuth = {
  tracker_id: string;
  title: string;
  companion_enabled: boolean;
  pin_hash: string | null;
  pin_salt: string | null;
  pin_version: number;
};

export type FinanceCompanionSession = {
  trackerId: string;
  pinVersion: number;
  exp: number;
};

export function financeCompanionCookieName(trackerId: string) {
  return `hiplah_finance_companion_${trackerId.replaceAll("-", "").slice(0, 12)}`;
}

export function financeThrottleKey(request: Request, financeToken: string) {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  return `finance_companion_pin:${ip}:${financeToken}`;
}

function financeSignature(payload: string, auth: FinanceCompanionAuth) {
  if (!auth.pin_hash || !auth.pin_salt) return "";
  return createHmac("sha256", `${auth.pin_hash}:${auth.pin_salt}`)
    .update(payload)
    .digest("base64url");
}

export function signFinanceCompanionSession(
  session: FinanceCompanionSession,
  auth: FinanceCompanionAuth,
) {
  const payload = Buffer.from(JSON.stringify(session), "utf8").toString(
    "base64url",
  );
  const signature = financeSignature(payload, auth);
  return `${payload}.${signature}`;
}

export function verifyFinanceCompanionSession(
  value: string | undefined,
  auth: FinanceCompanionAuth,
): FinanceCompanionSession | null {
  if (!value || !auth.companion_enabled || !auth.pin_hash || !auth.pin_salt) {
    return null;
  }
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) return null;

  const expected = financeSignature(payload, auth);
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
    ) as Partial<FinanceCompanionSession>;
    if (
      session.trackerId !== auth.tracker_id ||
      session.pinVersion !== auth.pin_version ||
      typeof session.exp !== "number" ||
      session.exp <= Date.now()
    ) {
      return null;
    }
    return session as FinanceCompanionSession;
  } catch {
    return null;
  }
}

export async function loadFinanceCompanionAuth(
  financeToken: string,
): Promise<FinanceCompanionAuth | null> {
  if (!financeToken || financeToken.length < 8 || financeToken.length > 128) {
    return null;
  }
  const service = createServiceClient();
  const { data, error } = await service.rpc("get_finance_companion_auth", {
    p_share_token: financeToken,
  });
  if (error || !data?.[0]) return null;
  return data[0] as FinanceCompanionAuth;
}

export async function loadFinanceCompanionDetail(
  trackerId: string,
): Promise<FinanceCompanionDetail | null> {
  const service = createServiceClient();
  const { data, error } = await service.rpc("get_finance_companion_tracker", {
    p_tracker_id: trackerId,
  });
  if (error || !data || typeof data !== "object") return null;

  const raw = data as {
    tracker?: {
      id: string;
      title: string;
      base_currency: string;
      fx_rates: unknown;
      created_at: string;
      updated_at: string;
    };
    members?: ExpenseTrackerMember[];
    entries?: ExpenseEntry[];
    plan_days?: FinancePlanDaySummary[];
  };
  if (!raw.tracker) return null;

  const members = Array.isArray(raw.members) ? raw.members : [];
  const entries: ExpenseEntry[] = (Array.isArray(raw.entries) ? raw.entries : []).map(
    (entry) => ({
      ...entry,
      fx_rate: Number(entry.fx_rate),
      splits: (Array.isArray(entry.splits) ? entry.splits : []).map(
        (s): ExpenseEntrySplit => ({
          ...s,
          share_value: s.share_value !== null ? Number(s.share_value) : null,
        }),
      ),
    }),
  );
  const planDays = Array.isArray(raw.plan_days) ? raw.plan_days : [];

  const { balances, settlements, totalSpentMinor } =
    computeBalancesAndSettlements(
      members.map((m) => m.id),
      entries,
    );

  return {
    tracker: {
      ...raw.tracker,
      fx_rates: parseFxRatesMap(raw.tracker.fx_rates),
    },
    members,
    entries,
    plan_days: planDays,
    balances,
    settlements,
    total_spent_minor: totalSpentMinor,
  };
}

export async function requireUnlockedFinanceCompanion(financeToken: string) {
  const auth = await loadFinanceCompanionAuth(financeToken);
  if (!auth || !auth.companion_enabled) {
    return {
      auth: null,
      response: Response.json(
        { error: "This expense tracker link is not active." },
        { status: 404 },
      ),
    } as const;
  }

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(
    financeCompanionCookieName(auth.tracker_id),
  )?.value;
  const session = verifyFinanceCompanionSession(cookieVal, auth);
  if (!session) {
    return {
      auth: null,
      response: Response.json(
        { error: "Enter the PIN to access this expense tracker." },
        { status: 401 },
      ),
    } as const;
  }

  return { auth, response: null } as const;
}
