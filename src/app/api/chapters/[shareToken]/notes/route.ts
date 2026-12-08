import {
  apiError,
  getAccessibleChapter,
  getChapterPhoto,
  isUuid,
} from "@/lib/chapter-interactions";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { isLinkAccessible } from "@/lib/visibility";

type NoteInput = {
  photoId?: unknown;
  authorName?: unknown;
  body?: unknown;
  website?: unknown;
};

export async function POST(
  request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const limit = rateLimit("note", getClientIp(request));
  if (!limit.allowed) {
    return apiError(
      "Too many notes. Please wait a few minutes and try again.",
      429,
      limit.retryAfterSeconds,
    );
  }

  let input: NoteInput;
  try {
    input = (await request.json()) as NoteInput;
  } catch {
    return apiError("Invalid request body.", 400);
  }

  const website = typeof input.website === "string" ? input.website.trim() : "";
  if (website) return Response.json({ ok: true });

  const photoId = typeof input.photoId === "string" ? input.photoId.trim() : "";
  const authorName =
    typeof input.authorName === "string" ? input.authorName.trim() : "";
  const body = typeof input.body === "string" ? input.body.trim() : "";
  if (
    !isUuid(photoId) ||
    authorName.length < 1 ||
    authorName.length > 40 ||
    body.length < 1 ||
    body.length > 400
  ) {
    return apiError("Add a name (1–40 characters) and note (1–400 characters).", 400);
  }

  const { shareToken } = await params;
  const { supabase, chapter, chapterIds } = await getAccessibleChapter(shareToken);
  if (!chapter || !isLinkAccessible(chapter.visibility)) {
    return apiError("Chapter not found.", 404);
  }
  if (!(await getChapterPhoto(supabase, chapterIds, photoId))) {
    return apiError("Photo not found.", 404);
  }

  const { data: note, error } = await supabase
    .from("photo_notes")
    .insert({ photo_id: photoId, author_name: authorName, body })
    .select("id, photo_id, author_name, body, created_at")
    .single();
  if (error) return apiError(error.message, 500);

  return Response.json({ note }, { status: 201 });
}
