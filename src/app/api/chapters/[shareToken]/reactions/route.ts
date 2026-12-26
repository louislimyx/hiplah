import { apiErrorResponse } from "@/lib/apiError";
import {
  apiError,
  getAccessibleChapter,
  getChapterPhoto,
  getReactionCounts,
  isUuid,
} from "@/lib/chapter-interactions";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { HEART_REACTION } from "@/lib/reactions";
import { createServiceClient } from "@/lib/supabase/service";
import { isLinkAccessible } from "@/lib/visibility";

type ReactionInput = {
  photoId?: unknown;
  emoji?: unknown;
  visitorId?: unknown;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const limit = await rateLimit("reaction", getClientIp(request));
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
    !isUuid(photoId) ||
    !visitorId ||
    visitorId.length > 128 ||
    emoji !== HEART_REACTION
  ) {
    return apiError("Invalid reaction.", 400);
  }

  const { shareToken } = await params;
  const { supabase, chapter, chapterIds } = await getAccessibleChapter(shareToken);
  if (!chapter || !isLinkAccessible(chapter.visibility)) {
    return apiError("Chapter not found.", 404);
  }
  if (!(await getChapterPhoto(supabase, chapterIds, photoId))) {
    return apiError("Photo not found.", 404);
  }

  const service = createServiceClient();
  const { data: existing, error: lookupError } = await service
    .from("photo_reactions")
    .select("id")
    .eq("photo_id", photoId)
    .eq("emoji", HEART_REACTION)
    .eq("visitor_id", visitorId)
    .maybeSingle();
  if (lookupError) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/reactions",
      lookupError,
      "Unable to update reaction.",
      500,
    );
  }

  const result = existing
    ? await service
        .from("photo_reactions")
        .delete()
        .eq("id", existing.id)
    : await service.from("photo_reactions").insert({
        photo_id: photoId,
        emoji: HEART_REACTION,
        visitor_id: visitorId,
      });
  if (result.error) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/reactions",
      result.error,
      "Unable to update reaction.",
      500,
    );
  }

  const reactions = await getReactionCounts(supabase, [photoId], visitorId);
  return Response.json({ reactions: reactions[photoId] });
}
