import type { Database } from "@/types/database";
import { createClient } from "@/lib/supabase/server";
import { getAccessibleChapterScope } from "@/lib/data/chapters";
import { HEART_REACTION } from "@/lib/reactions";

type ChapterRow = Pick<
  Database["public"]["Tables"]["chapters"]["Row"],
  | "id"
  | "owner_id"
  | "parent_chapter_id"
  | "visibility"
  | "allow_downloads"
>;

export async function getAccessibleChapter(shareToken: string) {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const { chapter, subchapters, chapterIds } =
    await getAccessibleChapterScope(supabase, shareToken, userData.user?.id);

  return {
    supabase,
    chapter: chapter as ChapterRow | null,
    subchapters,
    chapterIds,
    user: userData.user,
  };
}

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export function isUuid(value: string) {
  return UUID_PATTERN.test(value);
}

export async function getChapterPhoto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  chapterIds: string[],
  photoId: string,
) {
  const { data, error } = await supabase
    .from("photos")
    .select("id")
    .eq("id", photoId)
    .in("chapter_id", chapterIds)
    .maybeSingle();

  if (error) throw new Error(`Unable to validate photo: ${error.message}`);
  return data;
}

export async function getReactionCounts(
  supabase: Awaited<ReturnType<typeof createClient>>,
  photoIds: string[],
  visitorId?: string,
) {
  if (photoIds.length === 0) return {};

  const { data, error } = await supabase
    .from("photo_reactions")
    .select("photo_id, emoji, visitor_id")
    .in("photo_id", photoIds)
    .eq("emoji", HEART_REACTION);

  if (error) throw new Error(`Unable to load reactions: ${error.message}`);

  return Object.fromEntries(
    photoIds.map((photoId) => {
      const rows = (data ?? []).filter((row) => row.photo_id === photoId);
      return [
        photoId,
        [{
          emoji: HEART_REACTION,
          count: rows.length,
          reacted: Boolean(
            visitorId &&
              rows.some((row) => row.visitor_id === visitorId),
          ),
        }],
      ];
    }),
  );
}

export function apiError(message: string, status: number, retryAfterSeconds?: number) {
  const headers = new Headers({ "Content-Type": "application/json" });
  if (retryAfterSeconds) {
    headers.set("Retry-After", String(retryAfterSeconds));
  }
  return new Response(JSON.stringify({ error: message }), { status, headers });
}
