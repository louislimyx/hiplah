import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { toAccountQuotaUsage } from "@/lib/quotas";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import PlanViewClient from "./PlanViewClient";

export default function PlanPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ day?: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening plan...</main>}>
      <PlanContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function PlanContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ day?: string }>;
}) {
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile, error }, quotaUsage] = await Promise.all([
    supabase
      .from("profiles")
      .select("display_name, username, avatar_key, favorite_countries")
      .eq("id", user.id)
      .maybeSingle(),
    getUserQuotaUsage(supabase),
  ]);
  if (error) throw new Error(`Unable to load profile: ${error.message}`);

  return (
    <PlanViewClient
      planId={id}
      initialDayId={query.day}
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
