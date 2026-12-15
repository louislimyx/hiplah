import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import TripPlanWorkspace from "@/components/TripPlanWorkspace";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";

export default function PlanEditPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening plan builder...</main>}>
      <PlanEditContent params={params} />
    </Suspense>
  );
}

async function PlanEditContent({ params }: { params: Promise<{ id: string }> }) {
  await connection();
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("display_name, username, avatar_key, favorite_countries")
    .eq("id", user.id)
    .maybeSingle();
  if (error) throw new Error(`Unable to load profile: ${error.message}`);

  return (
    <TripPlanWorkspace
      planId={id}
      displayName={profile?.display_name?.trim() || null}
      username={profile?.username ?? null}
      avatarUrl={
        profile?.avatar_key ? await generateMediaUrl(profile.avatar_key) : null
      }
      email={user.email ?? null}
      favoriteCountries={profile?.favorite_countries ?? []}
      builder
    />
  );
}
