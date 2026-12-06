import {
  apiError,
  getAccessibleChapter,
  getChapterPhoto,
  getReactionCounts,
  reactionEmojis,
} from "@/lib/chapter-interactions";
import { getClientIp, rateLimit } from "@/lib/rate-limit";

type ReactionInput = {
  photoId?: unknown;
  emoji?: unknown;
  visitorId?: unknown;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const limit = rateLimit("reaction", getClientIp(request));
  if (!limit.allowed) {
    return apiError(
      "Too many reactions. Please wait a moment and try again.",
      429,
      limit.retryAfterSeconds,
    );
  }

  let input: ReactionInput;
  try {
    input = (await request.json()) as ReactionInput;
  } catch {
    return apiError("Invalid request body.", 400);
  }

  const photoId = typeof input.photoId === "string" ? input.photoId.trim() : "";
  const visitorId =
    typeof input.visitorId === "string" ? input.visitorId.trim() : "";
  const emoji = input.emoji;
  if (
    !photoId ||
    !visitorId ||
    visitorId.length > 128 ||
    !reactionEmojis.includes(
      emoji as (typeof reactionEmojis)[number],
    )
  ) {
    return apiError("Invalid reaction.", 400);
  }

  const { shareToken } = await params;
  const { supabase, chapter, chapterIds } = await getAccessibleChapter(shareToken);
  if (!chapter) return apiError("Chapter not found.", 404);
  if (!(await getChapterPhoto(supabase, chapterIds, photoId))) {
    return apiError("Photo not found.", 404);
  }

  const safeEmoji = emoji as (typeof reactionEmojis)[number];
  const { data: existing, error: lookupError } = await supabase
    .from("photo_reactions")
    .select("id")
    .eq("photo_id", photoId)
    .eq("emoji", safeEmoji)
    .eq("visitor_id", visitorId)
    .maybeSingle();
  if (lookupError) return apiError(lookupError.message, 500);

  const result = existing
    ? await supabase
        .from("photo_reactions")
        .delete()
        .eq("id", existing.id)
    : await supabase.from("photo_reactions").insert({
        photo_id: photoId,
        emoji: safeEmoji,
        visitor_id: visitorId,
      });
  if (result.error) return apiError(result.error.message, 500);

  const reactions = await getReactionCounts(supabase, [photoId], visitorId);
  return Response.json({ reactions: reactions[photoId] });
}
