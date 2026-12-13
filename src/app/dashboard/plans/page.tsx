import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { generateMediaUrl } from "@/lib/r2";
import type { Plan, PlanChapterSummary } from "@/lib/plan-types";
import { createClient } from "@/lib/supabase/server";
import PlansHub from "./PlansHub";

const PLAN_COLUMNS =
  "id, owner_id, chapter_id, title, country, start_date, end_date, share_token, show_on_chapter, companion_enabled, pin_version, created_at, updated_at";

export default function PlansPage() {
  return (
    <Suspense fallback={<main className="route-loading">Loading trip plans...</main>}>
      <PlansContent />
    </Suspense>
  );
}

async function PlansContent() {
  await connection();
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: plans, error }, { data: profile, error: profileError }] =
    await Promise.all([
      supabase
        .from("trip_plans")
        .select(PLAN_COLUMNS)
        .eq("owner_id", user.id)
        .order("start_date", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("display_name, username, avatar_key, favorite_countries")
        .eq("id", user.id)
        .maybeSingle(),
    ]);
  if (error) throw new Error(`Unable to load plans: ${error.message}`);
  if (profileError) throw new Error(`Unable to load profile: ${profileError.message}`);

  const planRows = plans ?? [];
  const linkedChapterIds = planRows
    .map((plan) => plan.chapter_id)
    .filter((id): id is string => Boolean(id));
  const [
    { data: linkedChapters, error: linkedChaptersError },
    { data: unlinkedChapters, error: unlinkedChaptersError },
    { data: days, error: daysError },
  ] =
    await Promise.all([
      linkedChapterIds.length
        ? supabase
            .from("chapters")
            .select("id, title, share_token, country, event_date, end_date")
            .in("id", linkedChapterIds)
            .eq("owner_id", user.id)
        : Promise.resolve({ data: [], error: null }),
      supabase
        .from("chapters")
        .select("id, title, share_token, country, event_date, end_date")
        .eq("owner_id", user.id)
        .is("parent_chapter_id", null)
        .order("event_date", { ascending: false, nullsFirst: false }),
      planRows.length
        ? supabase
            .from("trip_plan_days")
            .select("id, plan_id")
            .in("plan_id", planRows.map((plan) => plan.id))
        : Promise.resolve({ data: [], error: null }),
    ]);
  const chapterLoadError =
    linkedChaptersError ?? unlinkedChaptersError ?? daysError;
  if (chapterLoadError) {
    throw new Error(`Unable to load plan details: ${chapterLoadError.message}`);
  }
  const linkedIds = new Set(linkedChapterIds);
  const chapterById = new Map(
    (linkedChapters ?? []).map((chapter) => [chapter.id, chapter]),
  );
  const dayCounts = new Map<string, number>();
  for (const day of days ?? []) {
    dayCounts.set(day.plan_id, (dayCounts.get(day.plan_id) ?? 0) + 1);
  }
  const initialPlans: Plan[] = planRows.map((plan) => ({
    ...plan,
    day_count: dayCounts.get(plan.id) ?? 0,
    linked_chapter: plan.chapter_id ? chapterById.get(plan.chapter_id) ?? null : null,
  }));

  return (
    <PlansHub
      initialPlans={initialPlans}
      unlinkedChapters={(unlinkedChapters ?? []).filter(
        (chapter: PlanChapterSummary) => !linkedIds.has(chapter.id),
      )}
      favoriteCountries={profile?.favorite_countries ?? []}
      displayName={profile?.display_name?.trim() || null}
      username={profile?.username ?? null}
      avatarUrl={
        profile?.avatar_key ? await generateMediaUrl(profile.avatar_key) : null
      }
      email={user.email ?? null}
    />
  );
}
