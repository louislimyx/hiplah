import "server-only";

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Json } from "@/types/database";
import {
  VAULT_CATEGORIES,
  VAULT_STATUSES,
  VAULT_VISIBILITIES,
  resolveSafeTimezone,
  type VaultAttachment,
  type VaultBooking,
  type VaultBookingCategory,
  type VaultBookingDetails,
  type VaultBookingStatus,
  type VaultBookingVisibility,
  type VaultDetail,
} from "@/lib/vault-types";
import { normalizeCurrencyCode } from "@/lib/financeMath";

export const VAULT_SELECT =
  "id, owner_id, title, country, start_date, end_date, chapter_id, plan_id, finance_tracker_id, share_token, companion_enabled, pin_version, inbound_email_token, inbound_email_enabled, created_at, updated_at";

export const VAULT_BOOKING_SELECT =
  "id, vault_id, category, status, visibility, title, provider, confirmation_code, start_at, end_at, timezone, end_timezone, all_day, location_name, address, local_address, map_url, free_cancel_until, amount_minor, currency, details_json, notes, pushed_plan_stop_id, pushed_finance_entry_id, source, source_type, source_ref, needs_review, source_email_message_id, source_email_from, source_email_subject, source_email_received_at, sort_order, created_at, updated_at";

// Never expose r2_key to client payloads; only server streaming/delete routes read r2_key.
export const VAULT_ATTACHMENT_CLIENT_SELECT =
  "id, vault_id, booking_id, original_filename, mime_type, file_size_bytes, file_hash, is_primary, created_at";

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID_REGEX.test(value.trim());
}

export function generateVaultShareToken(): string {
  return randomBytes(16).toString("base64url");
}

export function generateVaultInboundToken(): string {
  return randomBytes(8).toString("hex");
}

export function parseRequiredText(
  value: unknown,
  maxLength: number,
  fieldLabel: string,
): { ok: true; value: string } | { ok: false; error: string } {
  if (typeof value !== "string") {
    return { ok: false, error: `${fieldLabel} is required.` };
  }
  const trimmed = value.trim();
  if (!trimmed) {
    return { ok: false, error: `${fieldLabel} is required.` };
  }
  return { ok: true, value: trimmed.slice(0, maxLength) };
}

export function parseOptionalText(
  value: unknown,
  maxLength: number,
): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed ? trimmed.slice(0, maxLength) : null;
}

export function parseDateOnly(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return null;
  const date = new Date(`${trimmed}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  return trimmed;
}

export function parseIsoTimestamp(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}

export function parseSafeHttpUrl(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.toString().slice(0, 1000);
  } catch {
    return null;
  }
}

export function parseVaultCategory(value: unknown): VaultBookingCategory {
  if (
    typeof value === "string" &&
    (VAULT_CATEGORIES as readonly string[]).includes(value)
  ) {
    return value as VaultBookingCategory;
  }
  return "other";
}

export function parseVaultStatus(value: unknown): VaultBookingStatus {
  if (
    typeof value === "string" &&
    (VAULT_STATUSES as readonly string[]).includes(value)
  ) {
    return value as VaultBookingStatus;
  }
  return "confirmed";
}

export function parseVaultVisibility(value: unknown): VaultBookingVisibility {
  if (
    typeof value === "string" &&
    (VAULT_VISIBILITIES as readonly string[]).includes(value)
  ) {
    return value as VaultBookingVisibility;
  }
  return "personal";
}

export function sanitizeVaultDetailsJson(value: unknown): VaultBookingDetails {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return {};
  }
  const out: VaultBookingDetails = {};
  const entries = Object.entries(value as Record<string, unknown>).slice(0, 24);
  for (const [rawKey, rawVal] of entries) {
    const key = rawKey.trim().toLowerCase().replace(/[^a-z0-9_]/g, "_").slice(0, 48);
    if (!key) continue;
    if (typeof rawVal === "string") {
      const cleaned = rawVal.trim().slice(0, 400);
      if (cleaned) out[key] = cleaned;
    } else if (typeof rawVal === "number" && Number.isFinite(rawVal)) {
      out[key] = String(rawVal);
    } else if (typeof rawVal === "boolean") {
      out[key] = rawVal ? "Yes" : "No";
    }
  }
  return out;
}

export function parseTimezoneOrNull(value: unknown): string | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const trimmed = value.trim().slice(0, 80);
  const resolved = resolveSafeTimezone(trimmed);
  return resolved === "UTC" && trimmed.toUpperCase() !== "UTC" ? null : resolved;
}

export type ParsedVaultBookingInput = {
  category: VaultBookingCategory;
  status: VaultBookingStatus;
  visibility: VaultBookingVisibility;
  title: string;
  provider: string | null;
  confirmation_code: string | null;
  start_at: string | null;
  end_at: string | null;
  timezone: string | null;
  end_timezone: string | null;
  all_day: boolean;
  location_name: string | null;
  address: string | null;
  local_address: string | null;
  map_url: string | null;
  free_cancel_until: string | null;
  amount_minor: number | null;
  currency: string | null;
  details_json: VaultBookingDetails;
  notes: string | null;
};

export function parseVaultBookingInput(
  raw: unknown,
): { ok: true; data: ParsedVaultBookingInput } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid booking payload." };
  }
  const body = raw as Record<string, unknown>;
  const titleRes = parseRequiredText(body.title, 180, "Title");
  if (!titleRes.ok) return titleRes;

  let amountMinor: number | null = null;
  if (body.amount_minor !== undefined && body.amount_minor !== null && body.amount_minor !== "") {
    const num = Number(body.amount_minor);
    if (!Number.isInteger(num) || num < 0 || num > 1_000_000_000) {
      return { ok: false, error: "Amount must be a valid non-negative number." };
    }
    amountMinor = num;
  }

  const currency =
    amountMinor !== null ? normalizeCurrencyCode(body.currency) : normalizeCurrencyCode(body.currency);

  return {
    ok: true,
    data: {
      category: parseVaultCategory(body.category),
      status: parseVaultStatus(body.status),
      visibility: parseVaultVisibility(body.visibility),
      title: titleRes.value,
      provider: parseOptionalText(body.provider, 120),
      confirmation_code: parseOptionalText(body.confirmation_code, 80),
      start_at: parseIsoTimestamp(body.start_at),
      end_at: parseIsoTimestamp(body.end_at),
      timezone: parseTimezoneOrNull(body.timezone),
      end_timezone: parseTimezoneOrNull(body.end_timezone),
      all_day: Boolean(body.all_day),
      location_name: parseOptionalText(body.location_name, 160),
      address: parseOptionalText(body.address, 300),
      local_address: parseOptionalText(body.local_address, 300),
      map_url: parseSafeHttpUrl(body.map_url),
      free_cancel_until: parseIsoTimestamp(body.free_cancel_until),
      amount_minor: amountMinor,
      currency,
      details_json: sanitizeVaultDetailsJson(body.details_json),
      notes: parseOptionalText(body.notes, 2000),
    },
  };
}

export async function verifyOwnedVaultLinks(
  supabase: SupabaseClient<Database>,
  userId: string,
  links: {
    planId?: string | null;
    financeTrackerId?: string | null;
    chapterId?: string | null;
  },
): Promise<{ ok: true } | { ok: false; error: string; status: 403 | 404 }> {
  const [planRes, financeRes, chapterRes] = await Promise.all([
    links.planId
      ? supabase
          .from("trip_plans")
          .select("id")
          .eq("id", links.planId)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: { id: "skip" }, error: null }),
    links.financeTrackerId
      ? supabase
          .from("expense_trackers")
          .select("id")
          .eq("id", links.financeTrackerId)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: { id: "skip" }, error: null }),
    links.chapterId
      ? supabase
          .from("chapters")
          .select("id")
          .eq("id", links.chapterId)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: { id: "skip" }, error: null }),
  ]);

  if (links.planId && !planRes.data) {
    return { ok: false, error: "Linked Plan not found.", status: 403 };
  }
  if (links.financeTrackerId && !financeRes.data) {
    return { ok: false, error: "Linked Expense Tracker not found.", status: 403 };
  }
  if (links.chapterId && !chapterRes.data) {
    return { ok: false, error: "Linked Chapter not found.", status: 403 };
  }

  return { ok: true };
}

export async function getOwnedVault(
  supabase: SupabaseClient<Database>,
  userId: string,
  vaultId: string,
) {
  if (!isUuid(vaultId)) return null;
  const { data, error } = await supabase
    .from("trip_vaults")
    .select(VAULT_SELECT)
    .eq("id", vaultId)
    .eq("owner_id", userId)
    .maybeSingle();
  if (error || !data) return null;
  return data;
}

export async function loadVaultDetail(
  supabase: SupabaseClient<Database>,
  userId: string,
  vaultId: string,
): Promise<VaultDetail | null> {
  const vault = await getOwnedVault(supabase, userId, vaultId);
  if (!vault) return null;

  const [
    { data: bookings, error: bookingsError },
    { data: attachments, error: attachmentsError },
    { data: linkedPlan },
    { data: linkedFinance },
    { data: linkedChapter },
  ] = await Promise.all([
    supabase
      .from("vault_bookings")
      .select(VAULT_BOOKING_SELECT)
      .eq("vault_id", vault.id)
      .order("start_at", { ascending: true, nullsFirst: false })
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("vault_attachments")
      .select(VAULT_ATTACHMENT_CLIENT_SELECT)
      .eq("vault_id", vault.id)
      .eq("owner_id", userId)
      .order("is_primary", { ascending: false })
      .order("created_at", { ascending: true }),
    vault.plan_id
      ? supabase
          .from("trip_plans")
          .select("id, title, country, start_date, end_date")
          .eq("id", vault.plan_id)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    vault.finance_tracker_id
      ? supabase
          .from("expense_trackers")
          .select("id, title, base_currency")
          .eq("id", vault.finance_tracker_id)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    vault.chapter_id
      ? supabase
          .from("chapters")
          .select("id, title, share_token, country")
          .eq("id", vault.chapter_id)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  if (bookingsError) {
    throw new Error(`Unable to load vault bookings: ${bookingsError.message}`);
  }
  if (attachmentsError) {
    throw new Error(
      `Unable to load vault attachments: ${attachmentsError.message}`,
    );
  }

  const attachmentsByBooking = new Map<string, VaultAttachment[]>();
  for (const att of attachments ?? []) {
    const list = attachmentsByBooking.get(att.booking_id) ?? [];
    list.push({
      ...att,
      file_size_bytes: Number(att.file_size_bytes),
    });
    attachmentsByBooking.set(att.booking_id, list);
  }

  const hydratedBookings: VaultBooking[] = (bookings ?? []).map((row) => {
    const isInboundEmail =
      row.source === "email_forward" ||
      row.source_type === "email_inbound" ||
      Boolean(row.source_email_message_id);
    return {
      ...row,
      email_text_body: null,
      email_html_snapshot: null,
      has_email_body: isInboundEmail,
      has_email_html: isInboundEmail,
      details_json: sanitizeVaultDetailsJson(row.details_json as Json),
      attachments: attachmentsByBooking.get(row.id) ?? [],
    };
  });

  return {
    ...vault,
    linked_plan: linkedPlan ?? null,
    linked_finance: linkedFinance ?? null,
    linked_chapter: linkedChapter ?? null,
    bookings: hydratedBookings,
  };
}
