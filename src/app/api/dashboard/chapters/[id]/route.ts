import { apiErrorResponse } from "@/lib/apiError";
import { revalidatePath } from "next/cache";
import { fetchRowsInChunks } from "@/lib/data/chapters";
import { normalizeDateRange } from "@/lib/dates";
import { getOwnedChapter, ownerErrorResponse } from "@/lib/chapter-owner";
import { deleteR2Objects } from "@/lib/r2";
import {
  getPrimaryRegionForCountries,
  normalizeCountries,
  serializeCountriesLegacy,
} from "@/lib/countries";
import {
  isChapterCategory,
  isSubchapterTag,
} from "@/lib/taxonomy";
import type { ChapterVisibility } from "@/types/database";
import {
  MAX_CHAPTER_SUBTITLE_LENGTH,
  MAX_CHAPTER_TITLE_LENGTH,
} from "@/lib/quotas";

type ChapterUpdateInput = {
  title?: unknown;
  subtitle?: unknown;
  eventDate?: unknown;
  endDate?: unknown;
  visibility?: unknown;
  allowDownloads?: unknown;
  country?: unknown;
  countries?: unknown;
  city?: unknown;
  category?: unknown;
  tag?: unknown;
};

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { supabase, chapter, user } = await getOwnedChapter(id);
  if (!chapter) return ownerErrorResponse(Boolean(user));

  let input: ChapterUpdateInput;
  try {
    input = (await request.json()) as ChapterUpdateInput;
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const title = typeof input.title === "string" ? input.title.trim() : "";
  const subtitle =
    typeof input.subtitle === "string" ? input.subtitle.trim() : "";
  const dateRange = normalizeDateRange(
    typeof input.eventDate === "string" || input.eventDate === null
      ? input.eventDate
      : chapter.event_date,
    typeof input.endDate === "string" || input.endDate === null
      ? input.endDate
      : chapter.end_date,
  );
  const visibility = mapVisibility(input.visibility);
  if (
    input.allowDownloads !== undefined &&
    typeof input.allowDownloads !== "boolean"
  ) {
    return Response.json(
      { error: "Allow downloads must be true or false." },
      { status: 400 },
    );
  }
  const hasCountriesUpdate =
    input.countries !== undefined || input.country !== undefined;
  const nextCountries = !hasCountriesUpdate
    ? undefined
    : Array.isArray(input.countries)
      ? normalizeCountries(
          input.countries.filter((c): c is string => typeof c === "string"),
        )
      : typeof input.country === "string"
        ? normalizeCountries(input.country)
        : [];
  const effectiveCountries =
    nextCountries && chapter.parent_chapter_id && nextCountries.length > 1
      ? nextCountries.slice(0, 1)
      : nextCountries;
  const country =
    effectiveCountries === undefined
      ? undefined
      : serializeCountriesLegacy(effectiveCountries);
  const city =
    input.city === undefined
      ? undefined
      : typeof input.city === "string"
        ? input.city.trim() || null
        : null;
  const category =
    input.category === undefined
      ? undefined
      : typeof input.category === "string"
        ? input.category.trim() || null
        : null;
  if (category && !isChapterCategory(category)) {
    return Response.json(
      { error: "Choose a valid category." },
      { status: 400 },
    );
  }
  const tag =
    input.tag === undefined
      ? undefined
      : typeof input.tag === "string"
        ? input.tag.trim() || null
        : null;
  if (tag && !isSubchapterTag(tag)) {
    return Response.json(
      { error: "Choose a valid subchapter tag." },
      { status: 400 },
    );
  }

  if (title.length < 1 || title.length > MAX_CHAPTER_TITLE_LENGTH) {
    return Response.json(
      { error: `Title must be between 1 and ${MAX_CHAPTER_TITLE_LENGTH} characters.` },
      { status: 400 },
    );
  }
  if (subtitle.length > MAX_CHAPTER_SUBTITLE_LENGTH) {
    return Response.json(
      { error: `Subtitle must be ${MAX_CHAPTER_SUBTITLE_LENGTH} characters or fewer.` },
      { status: 400 },
    );
  }
  if (dateRange.error) {
    return Response.json(
      { error: dateRange.error },
      { status: 400 },
    );
  }
  if (!visibility) {
    return Response.json(
      { error: "Choose Private, Link-only, or On Profile." },
      { status: 400 },
    );
  }
  if (chapter.parent_chapter_id && visibility === "profile") {
    return Response.json(
      { error: "Subchapters can only be Private or Link-only." },
      { status: 400 },
    );
  }

  const { data: updatedChapter, error } = await supabase
    .from("chapters")
    .update({
      title,
      subtitle: subtitle || null,
      event_date: dateRange.start,
      end_date: dateRange.end,
      visibility,
      allow_downloads: chapter.parent_chapter_id
        ? undefined
        : input.allowDownloads,
      countries: effectiveCountries,
      country,
      region:
        effectiveCountries === undefined
          ? undefined
          : getPrimaryRegionForCountries(effectiveCountries),
      city,
      category,
      tag: chapter.parent_chapter_id ? tag : undefined,
    })
    .eq("id", chapter.id)
    .eq("owner_id", user.id)
    .select("*")
    .maybeSingle();
  if (error) {
    return apiErrorResponse("api/dashboard/chapters/[id]", error, "Request failed. Please try again.", 500);
  }
  if (!updatedChapter) {
    return Response.json(
      { error: "You cannot edit this chapter." },
      { status: 403 },
    );
  }

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/chapters/${chapter.id}`);
  revalidatePath("/c", "layout");
  return Response.json({ chapter: updatedChapter });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { supabase, chapter, user } = await getOwnedChapter(id);
  if (!chapter) return ownerErrorResponse(Boolean(user));

  const { data: children, error: childError } = await supabase
    .from("chapters")
    .select("id")
    .eq("parent_chapter_id", chapter.id)
    .eq("owner_id", user.id);
  if (childError) {
    return apiErrorResponse("api/dashboard/chapters/[id]", childError, "Request failed. Please try again.", 500);
  }
  const chapterIds = [chapter.id, ...(children ?? []).map((item) => item.id)];
  const { data: photos, error: photoError } = await fetchRowsInChunks<{
    original_key: string | null;
    display_key: string | null;
    thumb_key: string | null;
    video_key: string | null;
  }>(chapterIds, (chunk, from, to) =>
    supabase
      .from("photos")
      .select("original_key, display_key, thumb_key, video_key", {
        count: "exact",
      })
      .in("chapter_id", chunk)
      .order("id", { ascending: true })
      .range(from, to),
  );
  if (photoError) {
    return apiErrorResponse("api/dashboard/chapters/[id]", photoError, "Request failed. Please try again.", 500);
  }

  try {
    await deleteR2Objects(
      (photos ?? []).flatMap((photo) => [
        photo.original_key,
        photo.display_key,
        photo.thumb_key,
        photo.video_key,
      ]),
    );
  } catch (error) {
    console.error("Chapter object deletion failed", error);
    return Response.json(
      { error: "Unable to delete the stored chapter files." },
      { status: 500 },
    );
  }

  const { error } = await supabase
    .from("chapters")
    .delete()
    .eq("id", chapter.id)
    .eq("owner_id", user.id);
  if (error) return apiErrorResponse("api/dashboard/chapters/[id]", error, "Request failed. Please try again.", 500);

  revalidatePath("/dashboard");
  return Response.json({ deleted: true });
}

function mapVisibility(value: unknown): ChapterVisibility | null {
  if (value === "Link-only" || value === "shareable") return "shareable";
  if (value === "Private" || value === "private") return "private";
  if (value === "On Profile" || value === "profile") return "profile";
  return null;
}
