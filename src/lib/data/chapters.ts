import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { isLinkAccessible } from "@/lib/visibility";

export const CHAPTER_COLUMNS =
  "id, owner_id, parent_chapter_id, sort_order, country, countries, region, city, category, tag, title, subtitle, event_date, end_date, visibility, allow_downloads, view_count, share_token, created_at";

export const BUILDER_PHOTO_COLUMNS =
  "id, chapter_id, src, display_key, thumb_key, media_type, video_key, video_mime_type, video_duration_seconds, video_size_bytes, is_cover, file_size_bytes, file_hash, original_filename, alt, aspect_ratio, orientation, caption, taken_at, sort_order, created_at";

export const VIEWER_PHOTO_COLUMNS =
  "id, chapter_id, src, original_key, display_key, thumb_key, media_type, video_key, video_mime_type, video_duration_seconds, video_size_bytes, is_cover, alt, aspect_ratio, orientation, caption, camera, lens, aperture, shutter_speed, iso, gps_latitude, gps_longitude, taken_at, sort_order, created_at";

const PAGE_SIZE = 1000;

type RowPage<T> = PromiseLike<{
  data: T[] | null;
  error: { message: string } | null;
  count: number | null;
}>;

// PostgREST caps responses (1,000 rows by default); page with the exact count so batched `.in()` reads never truncate.
export async function fetchAllRows<T>(
  fetchPage: (from: number, to: number) => RowPage<T>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const rows: T[] = [];
  let total: number | null = null;
  while (true) {
    const { data, error, count } = await fetchPage(
      rows.length,
      rows.length + PAGE_SIZE - 1,
    );
    if (error) return { data: rows, error };
    rows.push(...(data ?? []));
    total ??= count;
    if (!data || data.length === 0 || (total !== null && rows.length >= total)) {
      return { data: rows, error: null };
    }
  }
}

const ID_CHUNK_SIZE = 100;

// Keeps `.in()` URLs short and paginates each chunk; rows stay DB-ordered within a chunk, so order each query by a unique key.
export async function fetchRowsInChunks<T>(
  ids: string[],
  fetchPage: (chunk: string[], from: number, to: number) => RowPage<T>,
): Promise<{ data: T[]; error: { message: string } | null }> {
  const chunks: string[][] = [];
  for (let index = 0; index < ids.length; index += ID_CHUNK_SIZE) {
    chunks.push(ids.slice(index, index + ID_CHUNK_SIZE));
  }
  const results = await Promise.all(
    chunks.map((chunk) =>
      fetchAllRows<T>((from, to) => fetchPage(chunk, from, to)),
    ),
  );
  const failed = results.find((result) => result.error);
  return {
    data: results.flatMap((result) => result.data),
    error: failed?.error ?? null,
  };
}

export function groupBy<T>(rows: T[], key: (row: T) => string) {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const id = key(row);
    const group = groups.get(id);
    if (group) group.push(row);
    else groups.set(id, [row]);
  }
  return groups;
}

type CoverPhoto = {
  is_cover: boolean;
  sort_order: number;
  created_at: string;
};

type SubchapterWithPhotos<TPhoto> = {
  sort_order: number;
  created_at: string;
  photos: TPhoto[];
};

export function resolveChapterCover<TPhoto extends CoverPhoto>(
  chapterPhotos: TPhoto[],
  subchapters: SubchapterWithPhotos<TPhoto>[] = [],
): TPhoto | null {
  const directCover = resolvePhotos(chapterPhotos);
  if (directCover) return directCover;

  const orderedSubchapters = [...subchapters].sort(
    (left, right) =>
      left.sort_order - right.sort_order ||
      left.created_at.localeCompare(right.created_at),
  );
  for (const subchapter of orderedSubchapters) {
    const cover = resolvePhotos(subchapter.photos);
    if (cover) return cover;
  }
  return null;
}

function resolvePhotos<TPhoto extends CoverPhoto>(photos: TPhoto[]) {
  const cover = photos.find((photo) => photo.is_cover);
  if (cover) return cover;
  return [...photos].sort(
    (left, right) =>
      left.sort_order - right.sort_order ||
      left.created_at.localeCompare(right.created_at),
  )[0] ?? null;
}

type AccessibleChapter =
  Database["public"]["Tables"]["chapters"]["Row"];

export async function getAccessibleChapterScope(
  supabase: SupabaseClient<Database>,
  shareToken: string,
  userId?: string,
) {
  const { data: chapter, error } = await supabase
    .from("chapters")
    .select(CHAPTER_COLUMNS)
    .eq("share_token", shareToken)
    .maybeSingle();
  if (error) throw new Error(`Unable to load chapter: ${error.message}`);
  if (
    !chapter ||
    (!isLinkAccessible(chapter.visibility) && chapter.owner_id !== userId)
  ) {
    return { chapter: null, subchapters: [] as AccessibleChapter[], chapterIds: [] };
  }

  if (chapter.parent_chapter_id) {
    return {
      chapter,
      subchapters: [] as AccessibleChapter[],
      chapterIds: [chapter.id],
    };
  }

  const { data: subchapters, error: subchapterError } = await supabase
    .from("chapters")
    .select(CHAPTER_COLUMNS)
    .eq("parent_chapter_id", chapter.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (subchapterError) {
    throw new Error(`Unable to load subchapters: ${subchapterError.message}`);
  }
  const accessibleSubchapters = (subchapters ?? []).filter(
    (subchapter) =>
      isLinkAccessible(subchapter.visibility) || subchapter.owner_id === userId,
  );

  return {
    chapter,
    subchapters: accessibleSubchapters,
    chapterIds: [chapter.id, ...accessibleSubchapters.map((item) => item.id)],
  };
}

export async function getAccessibleChapterIds(
  supabase: SupabaseClient<Database>,
  shareToken: string,
  userId?: string,
) {
  return (await getAccessibleChapterScope(supabase, shareToken, userId)).chapterIds;
}
