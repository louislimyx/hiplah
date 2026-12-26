import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import {
  getOwnedVault,
  isUuid,
  parseOptionalText,
  parseRequiredText,
  parseSafeHttpUrl,
} from "@/lib/vault";
import { formatVaultDayKey, resolveSafeTimezone } from "@/lib/vault-types";
import { createClient } from "@/lib/supabase/server";

type Context = { params: Promise<{ id: string; bookingId: string }> };

function extractTimeInTimezone(
  iso: string | null,
  timezone: string | null,
  allDay: boolean,
): string | null {
  if (!iso || allDay) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  const tz = resolveSafeTimezone(timezone);
  const parts = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: tz,
  }).formatToParts(date);
  const h = parts.find((p) => p.type === "hour")?.value;
  const m = parts.find((p) => p.type === "minute")?.value;
  if (!h || !m) return null;
  return `${h === "24" ? "00" : h}:${m}`;
}

export async function POST(request: Request, context: Context) {
  const { id, bookingId } = await context.params;
  if (!isUuid(bookingId)) {
    return NextResponse.json({ error: "Invalid booking ID." }, { status: 400 });
  }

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
  if (!vault.plan_id) {
    return NextResponse.json(
      { error: "Link a Plan in Settings before pushing bookings." },
      { status: 400 },
    );
  }

  // Verify owner owns linked Plan
  const { data: plan } = await supabase
    .from("trip_plans")
    .select("id")
    .eq("id", vault.plan_id)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (!plan) {
    return NextResponse.json(
      { error: "Linked Plan not found." },
      { status: 404 },
    );
  }

  const { data: booking } = await supabase
    .from("vault_bookings")
    .select(
      "id, category, title, start_at, end_at, timezone, end_timezone, all_day, location_name, address, map_url, pushed_plan_stop_id",
    )
    .eq("id", bookingId)
    .eq("vault_id", vault.id)
    .maybeSingle();

  if (!booking) {
    return NextResponse.json({ error: "Booking not found." }, { status: 404 });
  }

  // Idempotency check: block duplicate only if the previously pushed stop still exists
  if (booking.pushed_plan_stop_id) {
    const { data: existingStop } = await supabase
      .from("trip_plan_stops")
      .select("id")
      .eq("id", booking.pushed_plan_stop_id)
      .maybeSingle();
    if (existingStop) {
      return NextResponse.json(
        { error: "This booking is already in your Plan." },
        { status: 409 },
      );
    }
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const planDayId = typeof body.planDayId === "string" ? body.planDayId.trim() : "";
  if (!isUuid(planDayId)) {
    return NextResponse.json(
      { error: "Choose a valid Plan day." },
      { status: 400 },
    );
  }

  const { data: planDays } = await supabase
    .from("trip_plan_days")
    .select("id, day_number, plan_date, stay_name, stay_map_url")
    .eq("plan_id", plan.id)
    .order("day_number", { ascending: true });

  const targetDay = (planDays ?? []).find((d) => d.id === planDayId);
  if (!targetDay) {
    return NextResponse.json(
      { error: "Selected day does not belong to the linked Plan." },
      { status: 404 },
    );
  }

  // Enforce plan stop caps (40/day, 200/plan)
  const dayIds = (planDays ?? []).map((d) => d.id);
  const [{ count: dayStopCount }, { count: totalStopCount }] = await Promise.all([
    supabase
      .from("trip_plan_stops")
      .select("id", { count: "exact", head: true })
      .eq("day_id", targetDay.id),
    supabase
      .from("trip_plan_stops")
      .select("id", { count: "exact", head: true })
      .in("day_id", dayIds),
  ]);

  if ((dayStopCount ?? 0) >= 40) {
    return NextResponse.json(
      { error: "That Plan day has reached its 40-stop limit." },
      { status: 403 },
    );
  }
  if ((totalStopCount ?? 0) >= 200) {
    return NextResponse.json(
      { error: "This Plan has reached its 200-stop limit." },
      { status: 403 },
    );
  }

  // Strictly sanitized non-PII stop fields (never copy PNR, passport/passenger info, costs, or file URLs)
  const defaultTitle =
    booking.category === "hotel"
      ? `Check-in: ${booking.title}`
      : booking.title;
  const titleRes = parseRequiredText(
    body.title ?? defaultTitle,
    160,
    "Stop title",
  );
  if (!titleRes.ok) {
    return NextResponse.json({ error: titleRes.error }, { status: 400 });
  }

  const rawStartTime =
    typeof body.startTime === "string"
      ? body.startTime.trim()
      : extractTimeInTimezone(booking.start_at, booking.timezone, booking.all_day);
  const startTime =
    rawStartTime && /^\d{2}:\d{2}$/.test(rawStartTime) ? rawStartTime : null;

  const address = parseOptionalText(
    body.address ?? booking.address ?? booking.location_name,
    300,
  );
  const mapUrl = parseSafeHttpUrl(body.mapUrl ?? booking.map_url);

  const { data: createdStop, error: stopError } = await supabase
    .from("trip_plan_stops")
    .insert({
      plan_id: plan.id,
      day_id: targetDay.id,
      title: titleRes.value,
      start_time: startTime,
      address,
      map_url: mapUrl,
      notes: null,
      sort_order: dayStopCount ?? 0,
    })
    .select("id")
    .single();

  if (stopError || !createdStop) {
    return apiErrorResponse("api/vault/[id]/bookings/[bookingId]/push-plan", stopError, "Unable to create Plan stop.", 400);
  }

  // Multi-night hotel stay population (optional, never silently overwrites)
  const populateStayAcrossNights = Boolean(body.populateStayAcrossNights);
  const overwriteExistingStay = Boolean(body.overwriteExistingStay);
  const populatedStayDayNumbers: number[] = [];

  if (booking.category === "hotel" && populateStayAcrossNights) {
    const stayName = parseOptionalText(
      booking.location_name || booking.title,
      160,
    );
    const checkInKey = booking.start_at
      ? formatVaultDayKey(booking.start_at, booking.timezone)
      : targetDay.plan_date;
    const checkOutKey = booking.end_at
      ? formatVaultDayKey(
          booking.end_at,
          booking.end_timezone ?? booking.timezone,
        )
      : null;

    if (stayName) {
      const candidateDays = (planDays ?? []).filter((d) => {
        if (!d.plan_date || !checkInKey || checkInKey === "unscheduled") {
          return d.id === targetDay.id;
        }
        if (checkOutKey && checkOutKey !== "unscheduled" && checkOutKey > checkInKey) {
          return d.plan_date >= checkInKey && d.plan_date < checkOutKey;
        }
        return d.plan_date === checkInKey;
      });

      for (const day of candidateDays) {
        const hasExisting = Boolean(day.stay_name?.trim());
        if (hasExisting && !overwriteExistingStay) continue;
        const { error: stayErr } = await supabase
          .from("trip_plan_days")
          .update({
            stay_name: stayName,
            stay_map_url: mapUrl ?? day.stay_map_url,
            updated_at: new Date().toISOString(),
          })
          .eq("id", day.id)
          .eq("plan_id", plan.id);
        if (!stayErr) {
          populatedStayDayNumbers.push(day.day_number);
        }
      }
    }
  }

  await supabase
    .from("vault_bookings")
    .update({
      pushed_plan_stop_id: createdStop.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", booking.id)
    .eq("vault_id", vault.id);

  await supabase
    .from("trip_plans")
    .update({ updated_at: new Date().toISOString() })
    .eq("id", plan.id)
    .eq("owner_id", user.id);

  return NextResponse.json(
    {
      stopId: createdStop.id,
      planId: plan.id,
      dayNumber: targetDay.day_number,
      populatedStayDayNumbers,
    },
    { status: 201 },
  );
}
