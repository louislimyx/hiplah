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

export function formatOwnerCollectionTitle(
  displayName: string | null | undefined,
  collectionName: string,
) {
  const trimmed = displayName?.trim();
  if (!trimmed) return `Your ${collectionName}`;
  return /s$/i.test(trimmed)
    ? `${trimmed}' ${collectionName}`
    : `${trimmed}'s ${collectionName}`;
}
