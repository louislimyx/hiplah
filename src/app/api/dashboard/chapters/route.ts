import { apiErrorResponse } from "@/lib/apiError";
import { revalidatePath } from "next/cache";
import { normalizeCreationDateRange } from "@/lib/dates";
import { createClient } from "@/lib/supabase/server";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import {
  MAX_CHAPTER_SUBTITLE_LENGTH,
  MAX_CHAPTER_TITLE_LENGTH,
  MAX_CHAPTERS_PER_USER,
  MAX_SUBCHAPTERS_PER_CHAPTER,
} from "@/lib/quotas";
import {
  getChapterCountries,
  getPrimaryRegionForCountries,
  normalizeCountries,
  serializeCountriesLegacy,
} from "@/lib/countries";
import {
  isChapterCategory,
  isSubchapterTag,
} from "@/lib/taxonomy";
import type { ChapterVisibility } from "@/types/database";

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return Response.json({ error: "Unauthorized." }, { status: 401 });

  const input = (await request.json().catch(() => ({}))) as {
    title?: unknown;
    parentChapterId?: unknown;
    country?: unknown;
    countries?: unknown;
    city?: unknown;
    category?: unknown;
    tag?: unknown;
    eventDate?: unknown;
    endDate?: unknown;
    subtitle?: unknown;
    visibility?: unknown;
    allowDownloads?: unknown;
  };
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title || title.length > MAX_CHAPTER_TITLE_LENGTH) {
    return Response.json(
      { error: `Title must be 1-${MAX_CHAPTER_TITLE_LENGTH} characters.` },
      { status: 400 },
    );
  }

  const parentChapterId =
    typeof input.parentChapterId === "string" && input.parentChapterId
      ? input.parentChapterId
      : null;
  let inheritedVisibility: ChapterVisibility = "private";
  let inheritedAllowDownloads = true;
  const hasExplicitCountryInput =
    input.countries !== undefined || input.country !== undefined;
  let resolvedCountries: string[] = Array.isArray(input.countries)
    ? normalizeCountries(
        input.countries.filter((c): c is string => typeof c === "string"),
      )
    : typeof input.country === "string"
      ? normalizeCountries(input.country)
      : [];

  let count = 0;
  if (parentChapterId) {
    const [
      { data: parent, error },
      { count: subchapterCount, error: countError },
    ] = await Promise.all([
      supabase
        .from("chapters")
        .select(
          "id, parent_chapter_id, visibility, allow_downloads, country, countries",
        )
        .eq("id", parentChapterId)
        .eq("owner_id", user.id)
        .maybeSingle(),
      supabase
        .from("chapters")
        .select("id", { count: "exact", head: true })
        .eq("parent_chapter_id", parentChapterId),
    ]);
    if (error) return apiErrorResponse("api/dashboard/chapters", error, "Request failed. Please try again.", 500);
    if (!parent) return Response.json({ error: "Parent chapter not found." }, { status: 403 });
    if (parent.parent_chapter_id) {
      return Response.json(
        { error: "Subchapters cannot contain subchapters." },
        { status: 400 },
      );
    }
    inheritedVisibility =
      parent.visibility === "profile" ? "shareable" : parent.visibility;
    inheritedAllowDownloads = parent.allow_downloads;
    if (!hasExplicitCountryInput) {
      const parentCountries = getChapterCountries(parent);
      resolvedCountries =
        parentCountries.length === 1 ? parentCountries : [];
    } else if (resolvedCountries.length > 1) {
      resolvedCountries = resolvedCountries.slice(0, 1);
    }
    if (countError) {
      return apiErrorResponse("api/dashboard/chapters", countError, "Request failed. Please try again.", 500);
    }
    count = subchapterCount ?? 0;
  } else {
    try {
      count = (await getUserQuotaUsage(supabase)).topLevelChapterCount;
    } catch (error) {
      return apiErrorResponse("api/dashboard/chapters", error, "Unable to load quota.", 500);
    }
  }
  const limit = parentChapterId
    ? MAX_SUBCHAPTERS_PER_CHAPTER
    : MAX_CHAPTERS_PER_USER;
  if (count >= limit) {
    return Response.json(
      { error: parentChapterId ? `A chapter can have up to ${limit} subchapters.` : `Friends Beta is limited to ${limit} chapters.` },
      { status: 403 },
    );
  }

  const city = typeof input.city === "string" ? input.city.trim() || null : null;
  const category =
    typeof input.category === "string" ? input.category.trim() || null : null;
  if (category && !isChapterCategory(category)) {
    return Response.json(
      { error: "Choose a valid category." },
      { status: 400 },
    );
  }
  const tag =
    typeof input.tag === "string" ? input.tag.trim() || null : null;
  if (tag && !isSubchapterTag(tag)) {
    return Response.json(
      { error: "Choose a valid subchapter tag." },
      { status: 400 },
    );
  }
  const dateRange = normalizeCreationDateRange(
    typeof input.eventDate === "string" ? input.eventDate : null,
    typeof input.endDate === "string" ? input.endDate : null,
  );
  if (dateRange.error) {
    return Response.json({ error: dateRange.error }, { status: 400 });
  }
  const subtitle =
    typeof input.subtitle === "string" ? input.subtitle.trim() || null : null;
  if (subtitle && subtitle.length > MAX_CHAPTER_SUBTITLE_LENGTH) {
    return Response.json(
      { error: `Subtitle must be ${MAX_CHAPTER_SUBTITLE_LENGTH} characters or fewer.` },
      { status: 400 },
    );
  }
  const requestedVisibility: ChapterVisibility =
    input.visibility === "private" ||
    input.visibility === "shareable" ||
    input.visibility === "profile"
      ? input.visibility
      : "shareable";
  if (
    input.allowDownloads !== undefined &&
    typeof input.allowDownloads !== "boolean"
  ) {
    return Response.json(
      { error: "Allow downloads must be true or false." },
      { status: 400 },
    );
  }
  const allowDownloads =
    input.allowDownloads === undefined ? true : input.allowDownloads;

  const { data: chapter, error } = await supabase
    .from("chapters")
    .insert({
      owner_id: user.id,
      title,
      subtitle,
      parent_chapter_id: parentChapterId,
      sort_order: count,
      visibility: parentChapterId ? inheritedVisibility : requestedVisibility,
      allow_downloads: parentChapterId
        ? inheritedAllowDownloads
        : allowDownloads,
      countries: resolvedCountries,
      country: serializeCountriesLegacy(resolvedCountries),
      region: getPrimaryRegionForCountries(resolvedCountries),
      city,
      category,
      tag: parentChapterId ? tag : null,
      event_date: dateRange.start,
      end_date: dateRange.end,
    })
    .select("*")
    .single();
  if (error) return apiErrorResponse("api/dashboard/chapters", error, "Request failed. Please try again.", 500);

  revalidatePath("/dashboard");
  if (parentChapterId) {
    revalidatePath(`/dashboard/chapters/${parentChapterId}`);
  }
  return Response.json({ chapter }, { status: 201 });
}
