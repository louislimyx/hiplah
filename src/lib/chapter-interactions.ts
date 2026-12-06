import type { Database } from "@/types/database";
import { createClient } from "@/lib/supabase/server";
import { getAccessibleChapterScope } from "@/lib/data/chapters";

type ChapterRow = Pick<
  Database["public"]["Tables"]["chapters"]["Row"],
  "id" | "owner_id" | "visibility"
>;

export const reactionEmojis = ["❤️", "🔥", "✨", "👏"] as const;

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
    .in("photo_id", photoIds);

  if (error) throw new Error(`Unable to load reactions: ${error.message}`);

  return Object.fromEntries(
    photoIds.map((photoId) => {
      const rows = (data ?? []).filter((row) => row.photo_id === photoId);
      return [
        photoId,
        reactionEmojis.map((emoji) => {
          const matching = rows.filter((row) => row.emoji === emoji);
          return {
            emoji,
            count: matching.length,
            reacted: Boolean(
              visitorId &&
                matching.some((row) => row.visitor_id === visitorId),
            ),
          };
        }),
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
