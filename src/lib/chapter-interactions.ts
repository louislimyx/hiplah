import type { Database } from "@/types/database";
import { createClient } from "@/lib/supabase/server";

type ChapterRow = Pick<
  Database["public"]["Tables"]["chapters"]["Row"],
  "id" | "owner_id" | "visibility"
>;

export const reactionEmojis = ["❤️", "🔥", "✨", "👏"] as const;

export async function getAccessibleChapter(shareToken: string) {
  const supabase = await createClient();
  const [{ data: userData }, { data: chapter, error }] = await Promise.all([
    supabase.auth.getUser(),
    supabase
      .from("chapters")
      .select("id, owner_id, visibility")
      .eq("share_token", shareToken)
      .maybeSingle(),
  ]);

  if (error) {
    throw new Error(`Unable to load chapter: ${error.message}`);
  }

  const accessible =
    chapter &&
    (chapter.visibility === "link_only" ||
      chapter.owner_id === userData.user?.id);

  return {
    supabase,
    chapter: accessible ? (chapter as ChapterRow) : null,
    user: userData.user,
  };
}

export async function getChapterPhoto(
  supabase: Awaited<ReturnType<typeof createClient>>,
  chapterId: string,
  photoId: string,
) {
  const { data, error } = await supabase
    .from("photos")
    .select("id")
    .eq("id", photoId)
    .eq("chapter_id", chapterId)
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
