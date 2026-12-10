import { redirect } from "next/navigation";
import { isProfileComplete } from "@/lib/profile";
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

  const { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();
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
      onboarding={
        (await searchParams).onboarding === "1" || !isProfileComplete(profile)
      }
    />
  );
}
