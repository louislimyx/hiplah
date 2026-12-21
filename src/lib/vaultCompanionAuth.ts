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
import { sanitizeVaultDetailsJson } from "@/lib/vault";
import type { VaultBooking, VaultCompanionDetail } from "@/lib/vault-types";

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

export type VaultCompanionAuth = {
  vault_id: string;
  title: string;
  companion_enabled: boolean;
  pin_hash: string | null;
  pin_salt: string | null;
  pin_version: number;
};

export type VaultCompanionSession = {
  vaultId: string;
  pinVersion: number;
  exp: number;
};

export function vaultCompanionCookieName(vaultId: string) {
  return `hiplah_vault_companion_${vaultId.replaceAll("-", "").slice(0, 12)}`;
}

export function vaultThrottleKey(request: Request, vaultToken: string) {
  const forwarded = request.headers.get("x-forwarded-for");
  const ip =
    forwarded?.split(",")[0]?.trim() ||
    request.headers.get("x-real-ip") ||
    "unknown";
  return `vault_companion_pin:${ip}:${vaultToken}`;
}

function vaultSignature(payload: string, auth: VaultCompanionAuth) {
  if (!auth.pin_hash || !auth.pin_salt) return "";
  return createHmac("sha256", `${auth.pin_hash}:${auth.pin_salt}`)
    .update(payload)
    .digest("base64url");
}

export function signVaultCompanionSession(
  session: VaultCompanionSession,
  auth: VaultCompanionAuth,
) {
  const payload = Buffer.from(JSON.stringify(session), "utf8").toString(
    "base64url",
  );
  const signature = vaultSignature(payload, auth);
  return `${payload}.${signature}`;
}

export function verifyVaultCompanionSession(
  value: string | undefined,
  auth: VaultCompanionAuth,
): VaultCompanionSession | null {
  if (!value || !auth.companion_enabled || !auth.pin_hash || !auth.pin_salt) {
    return null;
  }
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) return null;

  const expected = vaultSignature(payload, auth);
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
    ) as Partial<VaultCompanionSession>;
    if (
      session.vaultId !== auth.vault_id ||
      session.pinVersion !== auth.pin_version ||
      typeof session.exp !== "number" ||
      session.exp <= Date.now()
    ) {
      return null;
    }
    return session as VaultCompanionSession;
  } catch {
    return null;
  }
}

export async function loadVaultCompanionAuth(
  vaultToken: string,
): Promise<VaultCompanionAuth | null> {
  if (!vaultToken || vaultToken.length < 8 || vaultToken.length > 128) {
    return null;
  }
  const service = createServiceClient();
  const { data, error } = await service.rpc("get_vault_companion_auth", {
    p_share_token: vaultToken,
  });
  if (error || !data?.[0]) return null;
  return data[0] as VaultCompanionAuth;
}

export async function loadVaultCompanionDetail(
  vaultId: string,
): Promise<VaultCompanionDetail | null> {
  const service = createServiceClient();
  const { data, error } = await service.rpc("get_vault_companion_data", {
    p_vault_id: vaultId,
  });
  if (error || !data || typeof data !== "object") return null;

  const raw = data as {
    vault?: VaultCompanionDetail["vault"];
    bookings?: VaultBooking[];
  };
  if (!raw.vault) return null;

  const bookings: VaultBooking[] = (
    Array.isArray(raw.bookings) ? raw.bookings : []
  ).map((b) => ({
    ...b,
    details_json: sanitizeVaultDetailsJson(b.details_json),
    attachments: (Array.isArray(b.attachments) ? b.attachments : []).map(
      (att) => ({
        ...att,
        file_size_bytes: Number(att.file_size_bytes),
      }),
    ),
  }));

  return {
    vault: raw.vault,
    bookings,
  };
}

export async function requireUnlockedVaultCompanion(vaultToken: string) {
  const auth = await loadVaultCompanionAuth(vaultToken);
  if (!auth || !auth.companion_enabled) {
    return {
      auth: null,
      response: Response.json(
        { error: "This vault link is not active." },
        { status: 404 },
      ),
    } as const;
  }

  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(
    vaultCompanionCookieName(auth.vault_id),
  )?.value;
  const session = verifyVaultCompanionSession(cookieVal, auth);
  if (!session) {
    return {
      auth: null,
      response: Response.json(
        { error: "Enter the PIN to access this vault." },
        { status: 401 },
      ),
    } as const;
  }

  return { auth, response: null } as const;
}
