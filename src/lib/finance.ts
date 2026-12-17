import "server-only";

import { createClient } from "@/lib/supabase/server";
import { createShareToken, isRecord, isUuid } from "@/lib/plans";
import {
  fetchRowsInChunks,
  groupBy,
  resolveChapterCover,
} from "@/lib/data/chapters";
import { resolveChapterCoverUrl } from "@/lib/r2";
import {
  computeBalancesAndSettlements,
  normalizeCurrencyCode,
} from "@/lib/financeMath";
import type {
  ExpenseEntry,
  ExpenseEntrySplit,
  ExpenseTrackerDetail,
  ExpenseTrackerMember,
  ExpenseTrackerSummary,
  FinanceLinkedChapter,
  FinanceLinkedPlan,
  FinancePlanDaySummary,
} from "@/lib/finance-types";
import type { Json } from "@/types/database";

// Never select pin_hash or pin_salt! (share_token is owner-only; never exposed to non-owners)
export const TRACKER_SELECT =
  "id, owner_id, title, base_currency, fx_rates, chapter_id, plan_id, share_token, companion_enabled, created_at, updated_at";

export const MEMBER_SELECT = "id, tracker_id, name, sort_order, created_at";

export const ENTRY_SELECT =
  "id, tracker_id, client_tx_id, entry_type, title, category, amount_minor, currency, fx_rate, base_amount_minor, paid_by_member_id, split_type, plan_day_id, expense_date, notes, added_by, created_at, updated_at";

export const SPLIT_SELECT =
  "id, entry_id, member_id, share_value, amount_minor, base_amount_minor";

export type FinanceClient = Awaited<ReturnType<typeof createClient>>;

export function createTrackerShareToken() {
  return createShareToken();
}

export function parseFxRatesMap(value: unknown): Record<string, number> {
  if (!isRecord(value)) return {};
  const result: Record<string, number> = {};
  for (const [key, raw] of Object.entries(value)) {
    const code = normalizeCurrencyCode(key);
    if (!code) continue;
    const num = typeof raw === "number" ? raw : Number(raw);
    if (Number.isFinite(num) && num > 0) {
      result[code] = num;
    }
  }
  return result;
}

export function fxRatesToJson(rates: Record<string, number>): Json {
  return rates;
}

export async function getOwnedTracker(id: string) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return {
      supabase,
      user: null,
      tracker: null,
      response: Response.json({ error: "Unauthorized." }, { status: 401 }),
    } as const;
  }
  if (!isUuid(id)) {
    return {
      supabase,
      user,
      tracker: null,
      response: Response.json({ error: "Invalid tracker ID." }, { status: 400 }),
    } as const;
  }
  const { data: tracker, error } = await supabase
    .from("expense_trackers")
    .select(TRACKER_SELECT)
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (error) {
    return {
      supabase,
      user,
      tracker: null,
      response: Response.json({ error: error.message }, { status: 500 }),
    } as const;
  }
  if (!tracker) {
    return {
      supabase,
      user,
      tracker: null,
      response: Response.json(
        { error: "Expense tracker not found." },
        { status: 404 },
      ),
    } as const;
  }
  return {
    supabase,
    user,
    tracker: {
      ...tracker,
      fx_rates: parseFxRatesMap(tracker.fx_rates),
    },
    response: null,
  } as const;
}

export async function resolveCoverUrlsForChapters(
  supabase: FinanceClient,
  chapterIds: string[],
): Promise<Map<string, string>> {
  const uniqueIds = Array.from(new Set(chapterIds.filter(Boolean)));
  const coverUrls = new Map<string, string>();
  if (uniqueIds.length === 0) return coverUrls;

  const { data: subchapters, error: subError } = await supabase
    .from("chapters")
    .select("id, parent_chapter_id, sort_order, created_at")
    .in("parent_chapter_id", uniqueIds)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (subError) return coverUrls;

  const photoChapterIds = [
    ...uniqueIds,
    ...(subchapters ?? []).map((item) => item.id),
  ];
  const { data: coverPhotos, error: photoError } = await fetchRowsInChunks(
    photoChapterIds,
    (chunk, from, to) =>
      supabase
        .from("photos")
        .select(
          "id, chapter_id, thumb_key, display_key, src, is_cover, sort_order, created_at",
          { count: "exact" },
        )
        .in("chapter_id", chunk)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
  );
  if (photoError) return coverUrls;

  const photosByChapter = groupBy(coverPhotos, (photo) => photo.chapter_id);
  const subchaptersByChapter = groupBy(
    subchapters ?? [],
    (chapter) => chapter.parent_chapter_id ?? "",
  );

  await Promise.all(
    uniqueIds.map(async (chapterId) => {
      const subs = (subchaptersByChapter.get(chapterId) ?? []).map((sub) => ({
        ...sub,
        photos: photosByChapter.get(sub.id) ?? [],
      }));
      const cover = resolveChapterCover(
        photosByChapter.get(chapterId) ?? [],
        subs,
      );
      if (!cover) return;
      const url = await resolveChapterCoverUrl(cover);
      if (url) coverUrls.set(chapterId, url);
    }),
  );

  return coverUrls;
}

export async function listOwnedTrackerSummaries(
  supabase: FinanceClient,
  userId: string,
): Promise<ExpenseTrackerSummary[]> {
  const { data: trackers, error } = await supabase
    .from("expense_trackers")
    .select(TRACKER_SELECT)
    .eq("owner_id", userId)
    .order("updated_at", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    throw new Error(`Unable to load expense trackers: ${error.message}`);
  }
  const rows = trackers ?? [];
  if (rows.length === 0) return [];

  const trackerIds = rows.map((t) => t.id);
  const chapterIds = rows
    .map((t) => t.chapter_id)
    .filter((v): v is string => Boolean(v));
  const planIds = rows
    .map((t) => t.plan_id)
    .filter((v): v is string => Boolean(v));

  const [
    { data: members, error: membersError },
    { data: entries, error: entriesError },
    { data: chapters, error: chaptersError },
    { data: plans, error: plansError },
  ] = await Promise.all([
    supabase
      .from("expense_tracker_members")
      .select("id, tracker_id")
      .in("tracker_id", trackerIds),
    supabase
      .from("expense_entries")
      .select("id, tracker_id, entry_type, base_amount_minor")
      .in("tracker_id", trackerIds),
    chapterIds.length
      ? supabase
          .from("chapters")
          .select("id, title, share_token, country, event_date, end_date")
          .in("id", chapterIds)
          .eq("owner_id", userId)
      : Promise.resolve({ data: [], error: null }),
    planIds.length
      ? supabase
          .from("trip_plans")
          .select("id, title, country, start_date, end_date, chapter_id")
          .in("id", planIds)
          .eq("owner_id", userId)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const loadError = membersError ?? entriesError ?? chaptersError ?? plansError;
  if (loadError) {
    throw new Error(`Unable to load tracker details: ${loadError.message}`);
  }

  // Also resolve covers via plan.chapter_id if tracker.chapter_id is null
  const coverChapterIdByTracker = new Map<string, string>();
  const planById = new Map((plans ?? []).map((p) => [p.id, p]));
  for (const row of rows) {
    const coverChId =
      row.chapter_id ?? (row.plan_id ? planById.get(row.plan_id)?.chapter_id : null);
    if (coverChId) {
      coverChapterIdByTracker.set(row.id, coverChId);
    }
  }
  const coverUrls = await resolveCoverUrlsForChapters(
    supabase,
    Array.from(coverChapterIdByTracker.values()),
  );

  const chapterById = new Map((chapters ?? []).map((c) => [c.id, c]));
  const memberCountByTracker = new Map<string, number>();
  for (const m of members ?? []) {
    memberCountByTracker.set(
      m.tracker_id,
      (memberCountByTracker.get(m.tracker_id) ?? 0) + 1,
    );
  }
  const spentByTracker = new Map<string, number>();
  const expenseCountByTracker = new Map<string, number>();
  for (const e of entries ?? []) {
    if (e.entry_type === "expense") {
      spentByTracker.set(
        e.tracker_id,
        (spentByTracker.get(e.tracker_id) ?? 0) + e.base_amount_minor,
      );
      expenseCountByTracker.set(
        e.tracker_id,
        (expenseCountByTracker.get(e.tracker_id) ?? 0) + 1,
      );
    }
  }

  return rows.map((row) => {
    const coverChId = coverChapterIdByTracker.get(row.id);
    return {
      ...row,
      fx_rates: parseFxRatesMap(row.fx_rates),
      total_spent_minor: spentByTracker.get(row.id) ?? 0,
      expense_count: expenseCountByTracker.get(row.id) ?? 0,
      member_count: memberCountByTracker.get(row.id) ?? 0,
      linked_chapter: row.chapter_id
        ? (chapterById.get(row.chapter_id) ?? null)
        : null,
      linked_plan: row.plan_id ? (planById.get(row.plan_id) ?? null) : null,
      coverThumbnailUrl: coverChId ? (coverUrls.get(coverChId) ?? null) : null,
    };
  });
}

export async function loadTrackerDetail(
  supabase: FinanceClient,
  userId: string,
  tracker: ExpenseTrackerDetail["tracker"],
): Promise<ExpenseTrackerDetail> {
  const [
    { data: members, error: membersError },
    { data: entries, error: entriesError },
    { data: linkedChapter, error: chapterError },
    { data: linkedPlan, error: planError },
    { data: planDays, error: daysError },
  ] = await Promise.all([
    supabase
      .from("expense_tracker_members")
      .select(MEMBER_SELECT)
      .eq("tracker_id", tracker.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("expense_entries")
      .select(ENTRY_SELECT)
      .eq("tracker_id", tracker.id)
      .order("expense_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    tracker.chapter_id
      ? supabase
          .from("chapters")
          .select("id, title, share_token, country, event_date, end_date")
          .eq("id", tracker.chapter_id)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    tracker.plan_id
      ? supabase
          .from("trip_plans")
          .select("id, title, country, start_date, end_date, chapter_id")
          .eq("id", tracker.plan_id)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    tracker.plan_id
      ? supabase
          .from("trip_plan_days")
          .select("id, day_number, plan_date, title, sort_order")
          .eq("plan_id", tracker.plan_id)
          .order("sort_order", { ascending: true })
          .order("day_number", { ascending: true })
      : Promise.resolve({ data: [], error: null }),
  ]);

  const loadError =
    membersError ?? entriesError ?? chapterError ?? planError ?? daysError;
  if (loadError) {
    throw new Error(`Unable to load tracker data: ${loadError.message}`);
  }

  const entryRows = entries ?? [];
  const entryIds = entryRows.map((e) => e.id);
  const { data: splitRows, error: splitsError } = entryIds.length
    ? await supabase
        .from("expense_entry_splits")
        .select(SPLIT_SELECT)
        .in("entry_id", entryIds)
    : { data: [], error: null };

  if (splitsError) {
    throw new Error(`Unable to load expense splits: ${splitsError.message}`);
  }

  const splitsByEntry = groupBy(splitRows ?? [], (s) => s.entry_id);
  const hydratedEntries: ExpenseEntry[] = entryRows.map((entry) => ({
    ...entry,
    fx_rate: Number(entry.fx_rate),
    splits: (splitsByEntry.get(entry.id) ?? []).map(
      (s): ExpenseEntrySplit => ({
        ...s,
        share_value: s.share_value !== null ? Number(s.share_value) : null,
      }),
    ),
  }));

  const memberList: ExpenseTrackerMember[] = members ?? [];
  const { balances, settlements, totalSpentMinor } =
    computeBalancesAndSettlements(
      memberList.map((m) => m.id),
      hydratedEntries,
    );

  return {
    tracker,
    members: memberList,
    entries: hydratedEntries,
    linked_chapter: (linkedChapter as FinanceLinkedChapter | null) ?? null,
    linked_plan: (linkedPlan as FinanceLinkedPlan | null) ?? null,
    plan_days: (planDays as FinancePlanDaySummary[]) ?? [],
    balances,
    settlements,
    total_spent_minor: totalSpentMinor,
  };
}

/**
 * Validates ownership & 1-to-1 availability of planId and chapterId,
 * applying smart 3-way auto-pairing when only one side is provided.
 */
export async function resolveTrackerLinks(params: {
  supabase: FinanceClient;
  userId: string;
  planId?: string | null;
  chapterId?: string | null;
  excludeTrackerId?: string;
}): Promise<
  | { planId: string | null; chapterId: string | null }
  | { error: string; status: number }
> {
  const { supabase, userId, excludeTrackerId } = params;
  let planId = params.planId ?? null;
  let chapterId = params.chapterId ?? null;

  if (planId !== null) {
    if (!isUuid(planId)) {
      return { error: "Invalid plan ID.", status: 400 };
    }
    const { data: plan, error } = await supabase
      .from("trip_plans")
      .select("id, chapter_id")
      .eq("id", planId)
      .eq("owner_id", userId)
      .maybeSingle();
    if (error) return { error: error.message, status: 500 };
    if (!plan) {
      return { error: "You can only link a plan you own.", status: 403 };
    }
    const { data: existingPlanTracker, error: conflictError } = await supabase
      .from("expense_trackers")
      .select("id")
      .eq("plan_id", planId)
      .maybeSingle();
    if (conflictError) return { error: conflictError.message, status: 500 };
    if (existingPlanTracker && existingPlanTracker.id !== excludeTrackerId) {
      return {
        error: "That plan is already linked to another expense tracker.",
        status: 409,
      };
    }

    // Smart 3-way auto-pairing: if chapterId not explicitly passed, auto-link plan's chapter if available
    if (params.chapterId === undefined && plan.chapter_id) {
      const { data: existingChapterTracker } = await supabase
        .from("expense_trackers")
        .select("id")
        .eq("chapter_id", plan.chapter_id)
        .maybeSingle();
      if (
        !existingChapterTracker ||
        existingChapterTracker.id === excludeTrackerId
      ) {
        chapterId = plan.chapter_id;
      }
    }
  }

  if (chapterId !== null) {
    if (!isUuid(chapterId)) {
      return { error: "Invalid chapter ID.", status: 400 };
    }
    const { data: chapter, error } = await supabase
      .from("chapters")
      .select("id, parent_chapter_id")
      .eq("id", chapterId)
      .eq("owner_id", userId)
      .maybeSingle();
    if (error) return { error: error.message, status: 500 };
    if (!chapter || chapter.parent_chapter_id) {
      return {
        error: "You can only link a top-level chapter you own.",
        status: 403,
      };
    }
    const { data: existingChapterTracker, error: conflictError } =
      await supabase
        .from("expense_trackers")
        .select("id")
        .eq("chapter_id", chapterId)
        .maybeSingle();
    if (conflictError) return { error: conflictError.message, status: 500 };
    if (
      existingChapterTracker &&
      existingChapterTracker.id !== excludeTrackerId
    ) {
      return {
        error: "That chapter is already linked to another expense tracker.",
        status: 409,
      };
    }

    // Smart 3-way auto-pairing in reverse: if planId not explicitly passed, check if chapter has a linked plan
    if (params.planId === undefined && planId === null) {
      const { data: linkedPlan } = await supabase
        .from("trip_plans")
        .select("id")
        .eq("chapter_id", chapterId)
        .eq("owner_id", userId)
        .maybeSingle();
      if (linkedPlan) {
        const { data: existingPlanTracker } = await supabase
          .from("expense_trackers")
          .select("id")
          .eq("plan_id", linkedPlan.id)
          .maybeSingle();
        if (
          !existingPlanTracker ||
          existingPlanTracker.id === excludeTrackerId
        ) {
          planId = linkedPlan.id;
        }
      }
    }
  }

  return { planId, chapterId };
}
