import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import FinanceHub from "@/components/FinanceHub";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { listOwnedTrackerSummaries } from "@/lib/finance";
import { toAccountQuotaUsage } from "@/lib/quotas";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import type {
  LinkableChapterOption,
  LinkablePlanOption,
} from "@/lib/finance-types";

export default function FinancePage({
  searchParams,
}: {
  searchParams: Promise<{ linkPlan?: string; linkChapter?: string }>;
}) {
  return (
    <Suspense
      fallback={<main className="route-loading">Loading finance...</main>}
    >
      <FinanceContent searchParams={searchParams} />
    </Suspense>
  );
}

async function FinanceContent({
  searchParams,
}: {
  searchParams: Promise<{ linkPlan?: string; linkChapter?: string }>;
}) {
  await connection();
  const query = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    trackers,
    { data: profile, error: profileError },
    { data: allPlans, error: plansError },
    { data: allChapters, error: chaptersError },
    quotaUsage,
  ] = await Promise.all([
    listOwnedTrackerSummaries(supabase, user.id),
    supabase
      .from("profiles")
      .select(
        "display_name, username, avatar_key, preferred_currency, quick_converter_currency",
      )
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("trip_plans")
      .select("id, title, country, start_date, end_date, chapter_id")
      .eq("owner_id", user.id)
      .order("start_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("chapters")
      .select("id, title, country, event_date, end_date")
      .eq("owner_id", user.id)
      .is("parent_chapter_id", null)
      .order("event_date", { ascending: false, nullsFirst: false }),
    getUserQuotaUsage(supabase),
  ]);

  const loadError = profileError ?? plansError ?? chaptersError;
  if (loadError) {
    throw new Error(`Unable to load finance hub: ${loadError.message}`);
  }

  const usedPlanIds = new Set(
    trackers.map((t) => t.plan_id).filter((v): v is string => Boolean(v)),
  );
  const usedChapterIds = new Set(
    trackers.map((t) => t.chapter_id).filter((v): v is string => Boolean(v)),
  );
  const planIdByChapterId = new Map<string, string>();
  for (const plan of allPlans ?? []) {
    if (plan.chapter_id) {
      planIdByChapterId.set(plan.chapter_id, plan.id);
    }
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

  return (
    <FinanceHub
      initialTrackers={trackers}
      availablePlans={availablePlans}
      availableChapters={availableChapters}
      initialPreferredCurrency={profile?.preferred_currency || "USD"}
      initialQuickConverterCurrency={profile?.quick_converter_currency ?? null}
      initialLinkPlanId={query.linkPlan}
      initialLinkChapterId={query.linkChapter}
      displayName={profile?.display_name?.trim() || null}
      username={profile?.username ?? null}
      avatarUrl={
        profile?.avatar_key ? await generateMediaUrl(profile.avatar_key) : null
      }
      email={user.email ?? null}
      quota={toAccountQuotaUsage(quotaUsage)}
    />
  );
}
