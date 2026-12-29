import { redirect } from "next/navigation";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { isProfileComplete } from "@/lib/profile";
import { toAccountQuotaUsage } from "@/lib/quotas";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import ProfileSettings, { type ProfileSettingsData } from "./ProfileSettings";

export default async function ProfileSettingsPage({
  searchParams,
}: {
  searchParams: Promise<{ onboarding?: string }>;
}) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [{ data: profile, error }, quotaUsage, resolvedSearch] = await Promise.all([
    supabase
      .from("profiles")
      .select("username, display_name, bio, avatar_key")
      .eq("id", user.id)
      .maybeSingle(),
    getUserQuotaUsage(supabase),
    searchParams,
  ]);
  if (error) throw new Error(`Unable to load profile: ${error.message}`);

  const initialProfile: ProfileSettingsData = {
    username: profile?.username ?? null,
    displayName: profile?.display_name ?? "",
    bio: profile?.bio ?? "",
    avatarUrl: profile?.avatar_key
      ? await generateMediaUrl(profile.avatar_key)
      : null,
  };

  return (
    <ProfileSettings
      initialProfile={initialProfile}
      email={user.email ?? null}
      quota={toAccountQuotaUsage(quotaUsage)}
      onboarding={
        resolvedSearch.onboarding === "1" || !isProfileComplete(profile)
      }
    />
  );
}
