import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import ExpenseTrackerWorkspace from "@/components/ExpenseTrackerWorkspace";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import {
  loadTrackerDetail,
  parseFxRatesMap,
  TRACKER_SELECT,
} from "@/lib/finance";
import { isUuid } from "@/lib/plans";
import { toAccountQuotaUsage } from "@/lib/quotas";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import type {
  LinkableChapterOption,
  LinkablePlanOption,
} from "@/lib/finance-types";

export default function FinanceTrackerPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense
      fallback={
        <main className="route-loading">Opening expense tracker...</main>
      }
    >
      <FinanceTrackerContent params={params} />
    </Suspense>
  );
}

async function FinanceTrackerContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  if (!isUuid(id)) notFound();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    { data: trackerRow, error: trackerError },
    { data: profile, error: profileError },
    { data: otherTrackers, error: otherTrackersError },
    { data: allPlans, error: plansError },
    { data: allChapters, error: chaptersError },
    quotaUsage,
  ] = await Promise.all([
    supabase
      .from("expense_trackers")
      .select(TRACKER_SELECT)
      .eq("id", id)
      .eq("owner_id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("display_name, username, avatar_key, quick_converter_currency")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("expense_trackers")
      .select("id, plan_id, chapter_id")
      .eq("owner_id", user.id)
      .neq("id", id),
    supabase
      .from("trip_plans")
      .select("id, title, country, start_date, end_date, chapter_id")
      .eq("owner_id", user.id)
      .order("start_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("chapters")
      .select("id, title, country, category, event_date, end_date")
      .eq("owner_id", user.id)
      .is("parent_chapter_id", null)
      .order("event_date", { ascending: false, nullsFirst: false }),
    getUserQuotaUsage(supabase),
  ]);

  const loadError =
    trackerError ??
    profileError ??
    otherTrackersError ??
    plansError ??
    chaptersError;
  if (loadError) {
    throw new Error(`Unable to load expense tracker: ${loadError.message}`);
  }
  if (!trackerRow) notFound();

  const vaultFilters = [`finance_tracker_id.eq.${trackerRow.id}`];
  if (trackerRow.plan_id) vaultFilters.push(`plan_id.eq.${trackerRow.plan_id}`);
  if (trackerRow.chapter_id) vaultFilters.push(`chapter_id.eq.${trackerRow.chapter_id}`);

  const [detail, { data: vaultMatches }, avatarUrl] = await Promise.all([
    loadTrackerDetail(supabase, user.id, {
      ...trackerRow,
      fx_rates: parseFxRatesMap(trackerRow.fx_rates),
    }),
    supabase
      .from("trip_vaults")
      .select("id, title, finance_tracker_id")
      .eq("owner_id", user.id)
      .or(vaultFilters.join(","))
      .limit(3),
    profile?.avatar_key
      ? generateMediaUrl(profile.avatar_key)
      : Promise.resolve(null),
  ]);
  const linkedVault =
    (vaultMatches ?? []).find((v) => v.finance_tracker_id === trackerRow.id) ??
    vaultMatches?.[0] ??
    null;

  const usedPlanIds = new Set(
    (otherTrackers ?? [])
      .map((t) => t.plan_id)
      .filter((v): v is string => Boolean(v)),
  );
  const usedChapterIds = new Set(
    (otherTrackers ?? [])
      .map((t) => t.chapter_id)
      .filter((v): v is string => Boolean(v)),
  );
  const planIdByChapterId = new Map<string, string>();
  for (const plan of allPlans ?? []) {
    if (plan.chapter_id) planIdByChapterId.set(plan.chapter_id, plan.id);
  }

  const availablePlans: LinkablePlanOption[] = (allPlans ?? []).filter(
    (plan) => !usedPlanIds.has(plan.id),
  );
  const availableChapters: LinkableChapterOption[] = (allChapters ?? [])
    .filter((chapter) => !usedChapterIds.has(chapter.id))
    .map((chapter) => ({
      ...chapter,
      linked_plan_id: planIdByChapterId.get(chapter.id) ?? null,
    }));

  const linkedPlanRow =
    (allPlans ?? []).find((p) => p.id === trackerRow.plan_id) ?? null;
  const linkedChapterRow =
    (allChapters ?? []).find(
      (c) =>
        c.id === (trackerRow.chapter_id ?? linkedPlanRow?.chapter_id ?? null),
    ) ?? null;
  const tripMeta = {
    country: linkedPlanRow?.country ?? linkedChapterRow?.country ?? null,
    startDate:
      linkedPlanRow?.start_date ?? linkedChapterRow?.event_date ?? null,
    endDate: linkedPlanRow?.end_date ?? linkedChapterRow?.end_date ?? null,
    category: linkedChapterRow?.category ?? null,
  };

  return (
    <ExpenseTrackerWorkspace
      initialDetail={detail}
      linkedVault={linkedVault ? { id: linkedVault.id, title: linkedVault.title } : null}
      tripMeta={tripMeta}
      availablePlans={availablePlans}
      availableChapters={availableChapters}
      initialQuickConverterCurrency={profile?.quick_converter_currency ?? null}
      displayName={profile?.display_name?.trim() || null}
      username={profile?.username ?? null}
      avatarUrl={avatarUrl}
      email={user.email ?? null}
      quota={toAccountQuotaUsage(quotaUsage)}
    />
  );
}
