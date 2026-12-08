import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { isLinkAccessible } from "@/lib/visibility";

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
    .select("*")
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
    .select("*")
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
