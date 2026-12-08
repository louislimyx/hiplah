export const reservedUsernames = new Set([
  "dashboard",
  "login",
  "logout",
  "about",
  "terms",
  "privacy",
  "demo",
  "api",
  "c",
  "u",
  "settings",
  "profile",
  "admin",
  "hiplah",
  "support",
  "help",
  "new",
  "edit",
]);

export function normalizeUsername(value: string) {
  return value.trim().toLowerCase();
}

export function validateUsername(value: string): string | null {
  const username = normalizeUsername(value);
  if (username.length < 3 || username.length > 24) {
    return "Username must be 3 to 24 characters.";
  }
  if (!/^[a-z0-9][a-z0-9_-]*$/.test(username)) {
    return "Start with a letter or number. Use only lowercase letters, numbers, underscores, or hyphens.";
  }
  if (reservedUsernames.has(username)) {
    return "That username is reserved. Please choose another.";
  }
  return null;
}
