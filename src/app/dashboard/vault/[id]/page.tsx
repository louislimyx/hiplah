import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { toAccountQuotaUsage } from "@/lib/quotas";
import { generateMediaUrl } from "@/lib/r2";
import { parseFxRatesMap } from "@/lib/finance";
import { loadVaultDetail } from "@/lib/vault";
import type {
  VaultFinanceTrackerContext,
  VaultLinkableChapterOption,
  VaultLinkableFinanceOption,
  VaultLinkablePlanOption,
  VaultPlanDayOption,
} from "@/lib/vault-types";
import { createClient } from "@/lib/supabase/server";
import VaultWorkspace from "@/components/VaultWorkspace";

export default function VaultWorkspacePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Loading vault...</main>}>
      <VaultWorkspaceContent params={params} />
    </Suspense>
  );
}

async function VaultWorkspaceContent({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [detail, { data: profile }, quotaUsage, { data: allVaults }, { data: plans }, { data: finances }, { data: chapters }] =
    await Promise.all([
      loadVaultDetail(supabase, user.id, id),
      supabase
        .from("profiles")
        .select("display_name, username, avatar_key, favorite_countries")
        .eq("id", user.id)
        .maybeSingle(),
      getUserQuotaUsage(supabase),
      supabase
        .from("trip_vaults")
        .select("id, plan_id, finance_tracker_id, chapter_id")
        .eq("owner_id", user.id),
      supabase
        .from("trip_plans")
        .select("id, title, country, start_date, end_date, chapter_id")
        .eq("owner_id", user.id)
        .order("start_date", { ascending: false, nullsFirst: false }),
      supabase
        .from("expense_trackers")
        .select("id, title, base_currency, plan_id, chapter_id")
        .eq("owner_id", user.id)
        .order("updated_at", { ascending: false }),
      supabase
        .from("chapters")
        .select("id, title, country, category, event_date, end_date")
        .eq("owner_id", user.id)
        .is("parent_chapter_id", null)
        .order("event_date", { ascending: false, nullsFirst: false }),
    ]);

  if (!detail) notFound();

  const effectivePlanId = detail.plan_id;
  const [
    { data: planDayRows },
    { data: trackerRow },
    { data: trackerMembers },
    avatarUrl,
  ] = await Promise.all([
    effectivePlanId
      ? supabase
          .from("trip_plan_days")
          .select("id, day_number, plan_date, title, stay_name")
          .eq("plan_id", effectivePlanId)
          .order("day_number", { ascending: true })
      : Promise.resolve({ data: [] }),
    detail.finance_tracker_id
      ? supabase
          .from("expense_trackers")
          .select("id, title, base_currency, fx_rates, plan_id")
          .eq("id", detail.finance_tracker_id)
          .eq("owner_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    detail.finance_tracker_id
      ? supabase
          .from("expense_tracker_members")
          .select("id, name, sort_order")
          .eq("tracker_id", detail.finance_tracker_id)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true })
      : Promise.resolve({ data: [] }),
    profile?.avatar_key
      ? generateMediaUrl(profile.avatar_key)
      : Promise.resolve(null),
  ]);

  const linkedPlanDays: VaultPlanDayOption[] = (planDayRows ?? []).map((d) => ({
    id: d.id,
    day_number: d.day_number,
    plan_date: d.plan_date,
    title: d.title,
    stay_name: d.stay_name,
  }));

  const linkedFinanceContext: VaultFinanceTrackerContext | null = trackerRow
    ? {
        id: trackerRow.id,
        title: trackerRow.title,
        base_currency: trackerRow.base_currency,
        fx_rates: parseFxRatesMap(trackerRow.fx_rates),
        plan_id: trackerRow.plan_id,
        members: (trackerMembers ?? []).map((m) => ({
          id: m.id,
          name: m.name,
        })),
      }
    : null;

  const vaultByPlan = new Map<string, string>();
  const vaultByFinance = new Map<string, string>();
  const vaultByChapter = new Map<string, string>();
  for (const v of allVaults ?? []) {
    if (v.plan_id) vaultByPlan.set(v.plan_id, v.id);
    if (v.finance_tracker_id) vaultByFinance.set(v.finance_tracker_id, v.id);
    if (v.chapter_id) vaultByChapter.set(v.chapter_id, v.id);
  }

  const availablePlans: VaultLinkablePlanOption[] = (plans ?? []).map((p) => ({
    ...p,
    linked_vault_id: vaultByPlan.get(p.id) ?? null,
  }));
  const availableFinances: VaultLinkableFinanceOption[] = (finances ?? []).map(
    (f) => ({
      ...f,
      linked_vault_id: vaultByFinance.get(f.id) ?? null,
    }),
  );
  const availableChapters: VaultLinkableChapterOption[] = (chapters ?? []).map(
    (c) => ({
      ...c,
      linked_vault_id: vaultByChapter.get(c.id) ?? null,
    }),
  );

  const linkedChapterCategory =
    (chapters ?? []).find((c) => c.id === detail.chapter_id)?.category ?? null;

  return (
    <VaultWorkspace
      initialVault={detail}
      linkedChapterCategory={linkedChapterCategory}
      linkedPlanDays={linkedPlanDays}
      linkedFinanceContext={linkedFinanceContext}
      availablePlans={availablePlans}
      availableFinances={availableFinances}
      availableChapters={availableChapters}
      favoriteCountries={profile?.favorite_countries ?? []}
      displayName={profile?.display_name?.trim() || null}
      username={profile?.username ?? null}
      avatarUrl={avatarUrl}
      email={user.email ?? null}
      quota={toAccountQuotaUsage(quotaUsage)}
    />
  );
}
