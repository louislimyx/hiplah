import type { ChapterVisibility } from "@/types/database";

export function isLinkAccessible(visibility: ChapterVisibility) {
  return visibility === "shareable" || visibility === "profile";
}

export function isProfileListed(visibility: ChapterVisibility) {
  return visibility === "profile";
}

export function formatVisibilityLabel(visibility: ChapterVisibility) {
  if (visibility === "profile") return "On Profile";
  if (visibility === "shareable") return "Link-only";
  return "Private";
}
