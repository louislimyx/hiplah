"use server";

import { revalidatePath } from "next/cache";
import { normalizeCreationDateRange } from "@/lib/dates";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import {
  MAX_CHAPTER_SUBTITLE_LENGTH,
  MAX_CHAPTER_TITLE_LENGTH,
  MAX_CHAPTERS_PER_USER,
  MAX_SUBCHAPTERS_PER_CHAPTER,
} from "@/lib/quotas";
import {
  getRegionForCountry,
  isChapterCategory,
  isSubchapterTag,
} from "@/lib/taxonomy";
import { createClient } from "@/lib/supabase/server";

export type ChapterActionState = {
  message: string;
  shareToken?: string;
};

export async function createChapter(
  _previousState: ChapterActionState,
  formData: FormData,
): Promise<ChapterActionState> {
  const title = String(formData.get("title") ?? "").trim();
  const subtitle = String(formData.get("subtitle") ?? "").trim();
  const eventDate = String(formData.get("eventDate") ?? "").trim();
  const endDate = String(formData.get("endDate") ?? "").trim();
  const visibility = String(formData.get("visibility") ?? "private");
  const allowDownloadsInput = formData.get("allowDownloads");
  if (
    allowDownloadsInput !== null &&
    allowDownloadsInput !== "true" &&
    allowDownloadsInput !== "false"
  ) {
    return { message: "Choose whether visitors can download photos." };
  }
  const allowDownloads =
    allowDownloadsInput === null ? true : allowDownloadsInput === "true";
  const parentChapterId =
    String(formData.get("parentChapterId") ?? "").trim() || null;
  const country = String(formData.get("country") ?? "").trim() || null;
  const city = String(formData.get("city") ?? "").trim() || null;
  const category = String(formData.get("category") ?? "").trim() || null;
  const tag = String(formData.get("tag") ?? "").trim() || null;

  if (category && !isChapterCategory(category)) {
    return { message: "Choose a valid category." };
  }
  if (tag && !isSubchapterTag(tag)) {
    return { message: "Choose a valid tag." };
  }

  if (!title) return { message: "A chapter title is required." };
  if (title.length > MAX_CHAPTER_TITLE_LENGTH) {
    return { message: `Title must be ${MAX_CHAPTER_TITLE_LENGTH} characters or fewer.` };
  }
  if (subtitle.length > MAX_CHAPTER_SUBTITLE_LENGTH) {
    return {
      message: `Subtitle must be ${MAX_CHAPTER_SUBTITLE_LENGTH} characters or fewer.`,
    };
  }
  const dateRange = normalizeCreationDateRange(eventDate, endDate);
  if (dateRange.error) return { message: dateRange.error };
  if (
    visibility !== "private" &&
    visibility !== "shareable" &&
    !(visibility === "profile" && !parentChapterId)
  ) {
    return { message: "Choose a valid visibility." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { message: "Sign in before creating a chapter." };

  let inheritedAllowDownloads = allowDownloads;
  let count = 0;
  if (parentChapterId) {
    const [
      { data: parent, error: parentError },
      { count: subchapterCount, error: countError },
    ] = await Promise.all([
      supabase
        .from("chapters")
        .select("id, parent_chapter_id, allow_downloads")
        .eq("id", parentChapterId)
        .eq("owner_id", user.id)
        .maybeSingle(),
      supabase
        .from("chapters")
        .select("id", { count: "exact", head: true })
        .eq("parent_chapter_id", parentChapterId),
    ]);
    if (parentError) return { message: parentError.message };
    if (!parent) return { message: "Parent chapter not found." };
    if (parent.parent_chapter_id) {
      return { message: "Subchapters cannot contain subchapters." };
    }
    inheritedAllowDownloads = parent.allow_downloads;
    if (countError) return { message: countError.message };
    count = subchapterCount ?? 0;
  } else {
    try {
      count = (await getUserQuotaUsage(supabase)).topLevelChapterCount;
    } catch (error) {
      return {
        message: error instanceof Error ? error.message : "Unable to load chapter quota.",
      };
    }
  }
  const limit = parentChapterId
    ? MAX_SUBCHAPTERS_PER_CHAPTER
    : MAX_CHAPTERS_PER_USER;
  if (count >= limit) {
    return {
      message: parentChapterId
        ? `A chapter is limited to ${MAX_SUBCHAPTERS_PER_CHAPTER} subchapters.`
        : `Friends Beta is limited to ${MAX_CHAPTERS_PER_USER} chapters per account.`,
    };
  }

  const { data, error } = await supabase
    .from("chapters")
    .insert({
      owner_id: user.id,
      title,
      subtitle: subtitle || null,
      event_date: dateRange.start,
      end_date: dateRange.end,
      visibility:
        parentChapterId && visibility === "profile" ? "shareable" : visibility,
      allow_downloads: parentChapterId
        ? inheritedAllowDownloads
        : allowDownloads,
      parent_chapter_id: parentChapterId,
      sort_order: count,
      country,
      region: getRegionForCountry(country),
      city,
      category,
      tag: parentChapterId ? tag : null,
    })
    .select("share_token")
    .single();

  if (error) return { message: error.message };

  revalidatePath("/dashboard");
  return { message: "Chapter created.", shareToken: data.share_token };
}
