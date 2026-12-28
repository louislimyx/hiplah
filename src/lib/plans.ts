import "server-only";

import { randomBytes } from "node:crypto";
import { normalizeDateRange } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { MAX_SUBCHAPTERS_PER_CHAPTER } from "@/lib/quotas";
import { getRegionForCountry } from "@/lib/taxonomy";

export const MAX_PLAN_DAYS = 31;

export const PLAN_SELECT =
  "id, owner_id, chapter_id, title, country, start_date, end_date, share_token, show_on_chapter, companion_enabled, pin_version, created_at, updated_at";
export const DAY_SELECT =
  "id, plan_id, day_number, plan_date, title, summary, night_area, stay_name, stay_map_url, stay_latitude, stay_longitude, transports, linked_subchapter_id, sort_order, created_at, updated_at";
export const STOP_SELECT =
  "id, day_id, plan_id, start_time, title, address, map_url, latitude, longitude, drive_duration, notes, backup_option, added_by, sort_order, created_at, updated_at";

export type PlanClient = Awaited<ReturnType<typeof createClient>>;

export function createShareToken() {
  return randomBytes(18).toString("base64url");
}

export async function readJson(request: Request) {
  try {
    const value: unknown = await request.json();
    return isRecord(value) ? value : null;
  } catch {
    return null;
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
    value,
  );
}

export function parseRequiredText(value: unknown, label: string) {
  if (typeof value !== "string" || !value.trim()) {
    return { error: `${label} is required.` } as const;
  }
  return { value: value.trim() } as const;
}

export function parseOptionalText(value: unknown, label: string) {
  if (value === undefined) return { value: undefined } as const;
  if (value === null) return { value: null } as const;
  if (typeof value !== "string") {
    return { error: `${label} must be a string or null.` } as const;
  }
  return { value: value.trim() || null } as const;
}

export function parseMapUrl(value: unknown) {
  const parsed = parseOptionalText(value, "Map URL");
  if ("error" in parsed || parsed.value === undefined || parsed.value === null) {
    return parsed;
  }

  try {
    const url = new URL(parsed.value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return { error: "Map URL must use http or https." } as const;
    }
  } catch {
    return { error: "Enter a valid map URL." } as const;
  }
  return parsed;
}

export function parseStayMapUrl(value: unknown) {
  return parseMapUrlWithLabel(value, "Stay map link");
}

export function parseLatitude(value: unknown, label = "Latitude") {
  if (value === undefined) return { value: undefined } as const;
  if (value === null || value === "") return { value: null } as const;
  const num = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : Number.NaN;
  if (!Number.isFinite(num) || num < -90 || num > 90) {
    return { error: `${label} must be between -90 and 90.` } as const;
  }
  return { value: Math.round(num * 1e6) / 1e6 } as const;
}

export function parseLongitude(value: unknown, label = "Longitude") {
  if (value === undefined) return { value: undefined } as const;
  if (value === null || value === "") return { value: null } as const;
  const num = typeof value === "number" ? value : typeof value === "string" ? Number(value.trim()) : Number.NaN;
  if (!Number.isFinite(num) || num < -180 || num > 180) {
    return { error: `${label} must be between -180 and 180.` } as const;
  }
  return { value: Math.round(num * 1e6) / 1e6 } as const;
}

export function parseTransports(value: unknown) {
  if (value === undefined) return { value: undefined } as const;
  if (!Array.isArray(value) || value.some((item) => typeof item !== "string")) {
    return { error: "Transport must be a list of text items." } as const;
  }
  const seen = new Set<string>();
  const transports = value
    .map((item) => item.trim())
    .filter((item) => {
      const normalized = item.toLocaleLowerCase();
      if (!item || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    })
    .slice(0, 10);
  return { value: transports } as const;
}

function parseMapUrlWithLabel(value: unknown, label: string) {
  const parsed = parseOptionalText(value, label);
  if ("error" in parsed || parsed.value === undefined || parsed.value === null) {
    return parsed;
  }
  try {
    const url = new URL(parsed.value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      return { error: `${label} must use http or https.` } as const;
    }
  } catch {
    return { error: `Enter a valid ${label.toLocaleLowerCase()}.` } as const;
  }
  return parsed;
}

export function parsePlanDates(startValue: unknown, endValue: unknown) {
  if (startValue !== undefined && startValue !== null && typeof startValue !== "string") {
    return { error: "Start date must be a date or null." } as const;
  }
  if (endValue !== undefined && endValue !== null && typeof endValue !== "string") {
    return { error: "End date must be a date or null." } as const;
  }
  const range = normalizeDateRange(
    startValue as string | null | undefined,
    endValue as string | null | undefined,
  );
  return range.error
    ? ({ error: range.error } as const)
    : ({
        start: range.start,
        end:
          typeof endValue === "string" && endValue.trim()
            ? endValue.trim()
            : range.end,
      } as const);
}

export function buildPlanDays(
  planId: string,
  startDate: string | null,
  endDate: string | null,
) {
  const dates = dateSequence(startDate, endDate ?? startDate);
  if (dates.length > MAX_PLAN_DAYS) {
    return { error: `Plans are limited to ${MAX_PLAN_DAYS} auto-generated days.` } as const;
  }
  const effectiveDates = dates.length ? dates : [null];
  return {
    value: effectiveDates.map((planDate, index) => ({
      plan_id: planId,
      day_number: index + 1,
      plan_date: planDate,
      title: `Day ${index + 1}`,
      sort_order: index,
    })),
  } as const;
}

export async function getOwnedPlan(id: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      supabase,
      user: null,
      plan: null,
      response: Response.json({ error: "Unauthorized." }, { status: 401 }),
    } as const;
  }
  if (!isUuid(id)) {
    return {
      supabase,
      user,
      plan: null,
      response: Response.json({ error: "Invalid plan ID." }, { status: 400 }),
    } as const;
  }
  const { data: plan, error } = await supabase
    .from("trip_plans")
    .select(PLAN_SELECT)
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (error) {
    return {
      supabase,
      user,
      plan: null,
      response: Response.json({ error: error.message }, { status: 500 }),
    } as const;
  }
  if (!plan) {
    return {
      supabase,
      user,
      plan: null,
      response: Response.json(
        { error: "You cannot access this plan." },
        { status: 403 },
      ),
    } as const;
  }
  return { supabase, user, plan, response: null } as const;
}

export async function getOwnedDay(
  supabase: PlanClient,
  planId: string,
  dayId: string,
) {
  if (!isUuid(dayId)) {
    return {
      day: null,
      response: Response.json({ error: "Invalid day ID." }, { status: 400 }),
    } as const;
  }
  const { data: day, error } = await supabase
    .from("trip_plan_days")
    .select(DAY_SELECT)
    .eq("id", dayId)
    .eq("plan_id", planId)
    .maybeSingle();
  if (error) {
    return {
      day: null,
      response: Response.json({ error: error.message }, { status: 500 }),
    } as const;
  }
  if (!day) {
    return {
      day: null,
      response: Response.json({ error: "Plan day not found." }, { status: 404 }),
    } as const;
  }
  return { day, response: null } as const;
}

export async function getPlanContents(supabase: PlanClient, planIds: string[]) {
  if (planIds.length === 0) {
    return { days: [], stops: [], error: null } as const;
  }
  const [{ data: days, error: dayError }, { data: stops, error: stopError }] =
    await Promise.all([
      supabase
        .from("trip_plan_days")
        .select(DAY_SELECT)
        .in("plan_id", planIds)
        .order("sort_order", { ascending: true }),
      supabase
        .from("trip_plan_stops")
        .select(STOP_SELECT)
        .in("plan_id", planIds)
        .order("sort_order", { ascending: true }),
    ]);
  return {
    days: days ?? [],
    stops: stops ?? [],
    error: dayError ?? stopError,
  } as const;
}

export async function syncPlanToLinkedChapter(
    supabase: PlanClient,
    userId: string,
    planId: string,
  ) {
    const { data: plan, error: planError } = await supabase
      .from("trip_plans")
      .select("id, owner_id, chapter_id, title, country, start_date, end_date")
      .eq("id", planId)
      .eq("owner_id", userId)
      .maybeSingle();
    if (planError) throw new Error(planError.message);
    if (!plan) throw new Error("You cannot access this plan.");
    if (!plan.chapter_id) {
      throw new Error("Link or create a photo chapter first.");
    }

    const [
      { data: parent, error: parentError },
      { data: days, error: dayError },
      { data: existingSubchapters, error: subchapterError },
    ] = await Promise.all([
      supabase
        .from("chapters")
        .select(
          "id, owner_id, parent_chapter_id, category, visibility, allow_downloads",
        )
        .eq("id", plan.chapter_id)
        .eq("owner_id", userId)
        .maybeSingle(),
      supabase
        .from("trip_plan_days")
        .select(
          "id, day_number, title, plan_date, linked_subchapter_id, sort_order",
        )
        .eq("plan_id", plan.id)
        .order("sort_order", { ascending: true })
        .order("day_number", { ascending: true }),
      supabase
        .from("chapters")
        .select("id, title")
        .eq("parent_chapter_id", plan.chapter_id)
        .eq("owner_id", userId),
    ]);
    if (parentError || dayError || subchapterError) {
      throw new Error(
        parentError?.message ?? dayError?.message ?? subchapterError?.message,
      );
    }
    if (!parent || parent.parent_chapter_id) {
      throw new Error("The linked chapter is not available.");
    }

    const { error: chapterUpdateError } = await supabase
      .from("chapters")
      .update({
        title: plan.title,
        country: plan.country,
        region: getRegionForCountry(plan.country),
        event_date: plan.start_date,
        end_date: plan.end_date,
      })
      .eq("id", parent.id)
      .eq("owner_id", userId);
    if (chapterUpdateError) throw new Error(chapterUpdateError.message);

    const subchaptersById = new Map<string, { id: string; title: string }>(
      (existingSubchapters ?? []).map((subchapter) => [
        subchapter.id,
        subchapter,
      ]),
    );
    let updatedSubchapters = 0;
    let createdSubchapters = 0;
    let skippedAtCap = 0;
    const updatedLinks: { dayId: string; subchapterId: string }[] = [];

    for (const [dayIndex, day] of (days ?? []).entries()) {
      const title = day.title.trim() || `Day ${day.day_number}`;
      const existing = day.linked_subchapter_id
        ? subchaptersById.get(day.linked_subchapter_id)
        : null;
      if (existing) {
        const { error } = await supabase
          .from("chapters")
          .update({
            title,
            event_date: day.plan_date,
            end_date: day.plan_date,
            country: plan.country,
            region: getRegionForCountry(plan.country),
            sort_order: dayIndex,
          })
          .eq("id", existing.id)
          .eq("parent_chapter_id", parent.id)
          .eq("owner_id", userId);
        if (error) throw new Error(error.message);
        updatedSubchapters += 1;
        updatedLinks.push({ dayId: day.id, subchapterId: existing.id });
        continue;
      }
      if (
        (existingSubchapters?.length ?? 0) +
          createdSubchapters >=
        MAX_SUBCHAPTERS_PER_CHAPTER
      ) {
        skippedAtCap += 1;
        continue;
      }
      const { data: created, error } = await supabase
        .from("chapters")
        .insert({
          owner_id: userId,
          parent_chapter_id: parent.id,
          sort_order: dayIndex,
          title,
          event_date: day.plan_date,
          end_date: day.plan_date,
          visibility:
            parent.visibility === "profile" ? "shareable" : parent.visibility,
          allow_downloads: parent.allow_downloads,
          country: plan.country,
          region: getRegionForCountry(plan.country),
          category: parent.category,
        })
        .select("id")
        .single();
      if (error) throw new Error(error.message);
      const { error: linkError } = await supabase
        .from("trip_plan_days")
        .update({
          linked_subchapter_id: created.id,
          updated_at: new Date().toISOString(),
        })
        .eq("id", day.id)
        .eq("plan_id", plan.id);
      if (linkError) {
        await supabase.from("chapters").delete().eq("id", created.id).eq("owner_id", userId);
        throw new Error(linkError.message);
      }
      createdSubchapters += 1;
      updatedLinks.push({ dayId: day.id, subchapterId: created.id });
    }

    return {
      updatedChapter: true,
      updatedSubchapters,
      createdSubchapters,
      skippedAtCap,
      updatedLinks,
    };
}

function dateSequence(startDate: string | null, endDate: string | null) {
  if (!startDate) return [];
  const start = new Date(`${startDate}T00:00:00.000Z`);
  const end = new Date(`${endDate ?? startDate}T00:00:00.000Z`);
  const dates: string[] = [];
  for (
    let timestamp = start.valueOf();
    timestamp <= end.valueOf();
    timestamp += 86_400_000
  ) {
    dates.push(new Date(timestamp).toISOString().slice(0, 10));
    if (dates.length > MAX_PLAN_DAYS) break;
  }
  return dates;
}
