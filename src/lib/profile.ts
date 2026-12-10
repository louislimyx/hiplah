type ProfileCompletenessFields = {
  username?: string | null;
  display_name?: string | null;
};

export function isProfileComplete(
  profile: ProfileCompletenessFields | null | undefined,
) {
  return Boolean(
    profile?.username?.trim() && profile?.display_name?.trim(),
  );
}
