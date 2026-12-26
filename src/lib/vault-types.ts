export const VAULT_CATEGORIES = [
  "flight",
  "hotel",
  "car_rental",
  "train_ferry",
  "tour",
  "ticket",
  "insurance",
  "other",
] as const;

export type VaultBookingCategory = (typeof VAULT_CATEGORIES)[number];

export const VAULT_CATEGORY_LABELS: Record<VaultBookingCategory, string> = {
  flight: "Flight",
  hotel: "Hotel / Stay",
  car_rental: "Car Rental",
  train_ferry: "Train / Ferry",
  tour: "Tour",
  ticket: "Ticket",
  insurance: "Insurance",
  other: "Other",
};

export const VAULT_STATUSES = ["confirmed", "pending", "cancelled"] as const;
export type VaultBookingStatus = (typeof VAULT_STATUSES)[number];

export const VAULT_STATUS_LABELS: Record<VaultBookingStatus, string> = {
  confirmed: "Confirmed",
  pending: "Pending",
  cancelled: "Cancelled",
};

export const VAULT_VISIBILITIES = ["personal", "shared"] as const;
export type VaultBookingVisibility = (typeof VAULT_VISIBILITIES)[number];

export type VaultBookingDetails = {
  flight_number?: string;
  departure_airport?: string;
  arrival_airport?: string;
  terminal?: string;
  gate?: string;
  seat?: string;
  baggage?: string;
  cabin_class?: string;
  passenger_names?: string;
  room_type?: string;
  guests_count?: string;
  check_in_window?: string;
  check_out_window?: string;
  breakfast_included?: string;
  check_in_instructions?: string;
  pickup_location?: string;
  dropoff_location?: string;
  vehicle_class?: string;
  fuel_policy?: string;
  insurance_tier?: string;
  line_name?: string;
  coach?: string;
  departure_station?: string;
  arrival_station?: string;
  meeting_point?: string;
  duration?: string;
  entry_window?: string;
  inclusions?: string;
  policy_number?: string;
  emergency_phone?: string;
  coverage_summary?: string;
  contact_phone?: string;
  [key: string]: string | undefined;
};

export type VaultAttachment = {
  id: string;
  vault_id: string;
  booking_id: string;
  original_filename: string;
  mime_type: "application/pdf" | "image/jpeg" | "image/png" | "image/webp";
  file_size_bytes: number;
  file_hash: string | null;
  is_primary: boolean;
  created_at: string;
};

export type VaultBooking = {
  id: string;
  vault_id: string;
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
  pushed_plan_stop_id: string | null;
  pushed_finance_entry_id: string | null;
  source?: "manual" | "ai_import" | "email_forward";
  source_type: "manual" | "ai_import" | "email_inbound";
  source_ref: string | null;
  needs_review?: boolean;
  source_email_from?: string | null;
  source_email_subject?: string | null;
  source_email_received_at?: string | null;
  email_text_body?: string | null;
  email_html_snapshot?: string | null;
  has_email_body?: boolean;
  has_email_html?: boolean;
  sort_order: number;
  created_at: string;
  updated_at: string;
  attachments: VaultAttachment[];
};

export function bookingHasEmail(
  booking: Pick<
    VaultBooking,
    "email_html_snapshot" | "email_text_body" | "has_email_html" | "has_email_body"
  > | null | undefined,
): boolean {
  if (!booking) return false;
  return Boolean(
    booking.has_email_html ||
      booking.has_email_body ||
      booking.email_html_snapshot?.trim() ||
      booking.email_text_body?.trim(),
  );
}

export type VaultLinkedPlan = {
  id: string;
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
};

export type VaultLinkedFinance = {
  id: string;
  title: string;
  base_currency: string;
};

export type VaultLinkedChapter = {
  id: string;
  title: string;
  share_token: string;
  country: string | null;
};

export type VaultSummary = {
  id: string;
  owner_id: string;
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
  chapter_id: string | null;
  plan_id: string | null;
  finance_tracker_id: string | null;
  share_token: string;
  companion_enabled: boolean;
  pin_version: number;
  inbound_email_token?: string | null;
  inbound_email_enabled?: boolean;
  created_at: string;
  updated_at: string;
  booking_count: number;
  shared_count: number;
  free_cancel_upcoming_count: number;
  next_booking_title: string | null;
  next_booking_start_at: string | null;
  next_booking_timezone: string | null;
  linked_plan: VaultLinkedPlan | null;
  linked_finance: VaultLinkedFinance | null;
  linked_chapter: VaultLinkedChapter | null;
  coverThumbnailUrl: string | null;
};

export type VaultDetail = {
  id: string;
  owner_id: string;
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
  chapter_id: string | null;
  plan_id: string | null;
  finance_tracker_id: string | null;
  share_token: string;
  companion_enabled: boolean;
  pin_version: number;
  inbound_email_token?: string | null;
  inbound_email_enabled?: boolean;
  created_at: string;
  updated_at: string;
  linked_plan: VaultLinkedPlan | null;
  linked_finance: VaultLinkedFinance | null;
  linked_chapter: VaultLinkedChapter | null;
  bookings: VaultBooking[];
};

export type VaultCompanionDetail = {
  vault: {
    id: string;
    title: string;
    country: string | null;
    start_date: string | null;
    end_date: string | null;
    updated_at: string;
  };
  bookings: VaultBooking[];
};

export type VaultPlanDayOption = {
  id: string;
  day_number: number;
  plan_date: string | null;
  title: string;
  stay_name: string | null;
};

export type VaultFinanceTrackerContext = {
  id: string;
  title: string;
  base_currency: string;
  fx_rates: Record<string, number>;
  plan_id: string | null;
  members: Array<{ id: string; name: string }>;
};

export type VaultLinkablePlanOption = {
  id: string;
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
  chapter_id: string | null;
  linked_vault_id: string | null;
};

export type VaultLinkableFinanceOption = {
  id: string;
  title: string;
  base_currency: string;
  plan_id: string | null;
  chapter_id: string | null;
  linked_vault_id: string | null;
};

export type VaultLinkableChapterOption = {
  id: string;
  title: string;
  country: string | null;
  event_date: string | null;
  end_date: string | null;
  linked_vault_id: string | null;
};

/**
 * Formats an ISO timestamptz strictly in the booking's stored IANA timezone
 * (falling back to UTC when null) so departure/check-in times NEVER shift
 * to the viewer's device timezone before travel.
 */
export function formatVaultDateTime(
  iso: string | null | undefined,
  timezone: string | null | undefined,
  options: { allDay?: boolean; includeYear?: boolean; timeOnly?: boolean; dateOnly?: boolean } = {},
): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const tz = resolveSafeTimezone(timezone);

  if (options.timeOnly) {
    return new Intl.DateTimeFormat("en-GB", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
      timeZone: tz,
      timeZoneName: "short",
    }).format(date);
  }

  if (options.allDay || options.dateOnly) {
    return new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      day: "numeric",
      month: "short",
      ...(options.includeYear ? { year: "numeric" } : {}),
      timeZone: tz,
    }).format(date);
  }

  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(options.includeYear ? { year: "numeric" } : {}),
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz,
    timeZoneName: "short",
  }).format(date);
}

export function formatVaultDayKey(
  iso: string | null | undefined,
  timezone: string | null | undefined,
): string {
  if (!iso) return "unscheduled";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "unscheduled";
  const tz = resolveSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone: tz,
  }).formatToParts(date);
  const y = parts.find((p) => p.type === "year")?.value;
  const m = parts.find((p) => p.type === "month")?.value;
  const d = parts.find((p) => p.type === "day")?.value;
  return y && m && d ? `${y}-${m}-${d}` : "unscheduled";
}

export function formatVaultDayHeading(dayKey: string): string {
  if (dayKey === "unscheduled") return "Unscheduled";
  const [y, m, d] = dayKey.split("-").map(Number);
  if (!y || !m || !d) return dayKey;
  const utcDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(utcDate);
}

export function resolveSafeTimezone(timezone: string | null | undefined): string {
  const trimmed = timezone?.trim();
  if (!trimmed) return "UTC";
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: trimmed });
    return trimmed;
  } catch {
    return "UTC";
  }
}

export function formatFreeCancelCountdown(
  freeCancelUntil: string | null | undefined,
  timezone: string | null | undefined,
  nowMs = Date.now(),
): { label: string; urgent: boolean; expired: boolean } | null {
  if (!freeCancelUntil) return null;
  const target = new Date(freeCancelUntil);
  if (Number.isNaN(target.getTime())) return null;
  const diffMs = target.getTime() - nowMs;
  const tz = resolveSafeTimezone(timezone);
  const dateLabel = new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: tz,
  }).format(target);

  if (diffMs <= 0) {
    return {
      label: `Free cancel ended ${dateLabel}`,
      urgent: false,
      expired: true,
    };
  }
  const daysLeft = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
  const hoursLeft = Math.ceil(diffMs / (1000 * 60 * 60));
  if (hoursLeft <= 24) {
    return {
      label: `Free cancel until ${dateLabel} · ${hoursLeft}h left`,
      urgent: true,
      expired: false,
    };
  }
  return {
    label: `Free cancel until ${dateLabel} · ${daysLeft} ${daysLeft === 1 ? "day" : "days"} left`,
    urgent: daysLeft <= 5,
    expired: false,
  };
}

export function buildVaultMapLink(booking: {
  map_url: string | null;
  address: string | null;
  local_address: string | null;
  location_name: string | null;
  title: string;
}): string | null {
  if (booking.map_url && /^https?:\/\//i.test(booking.map_url)) {
    return booking.map_url;
  }
  const query =
    booking.address?.trim() ||
    booking.local_address?.trim() ||
    booking.location_name?.trim();
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}
