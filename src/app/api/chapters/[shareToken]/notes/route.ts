import { apiErrorResponse } from "@/lib/apiError";
import {
  apiError,
  getAccessibleChapter,
  getChapterPhoto,
  isUuid,
} from "@/lib/chapter-interactions";
import {
  GUEST_TOKEN_COOKIE,
  GUEST_TOKEN_COOKIE_OPTIONS,
  generateGuestToken,
  hashGuestToken,
} from "@/lib/guestToken";
import {
  NOTE_AUTHOR_MAX_LENGTH,
  normalizeNoteBody,
} from "@/lib/photo-notes";
import { getClientIp, rateLimit } from "@/lib/rate-limit";
import { createServiceClient } from "@/lib/supabase/service";
import { isLinkAccessible } from "@/lib/visibility";
import { cookies } from "next/headers";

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
  const limit = await rateLimit("note", getClientIp(request));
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
  const body = normalizeNoteBody(input.body);
  if (
    !isUuid(photoId) ||
    authorName.length < 1 ||
    authorName.length > NOTE_AUTHOR_MAX_LENGTH ||
    !body
  ) {
    return apiError("Add a name (1-40 characters) and note (1-400 characters).", 400);
  }

  const { shareToken } = await params;
  const { supabase, chapter, chapterIds, user } =
    await getAccessibleChapter(shareToken);
  if (!chapter || !isLinkAccessible(chapter.visibility)) {
    return apiError("Chapter not found.", 404);
  }
  if (!(await getChapterPhoto(supabase, chapterIds, photoId))) {
    return apiError("Photo not found.", 404);
  }

  const cookieStore = await cookies();
  const guestToken = user
    ? null
    : cookieStore.get(GUEST_TOKEN_COOKIE)?.value || generateGuestToken();
  const service = createServiceClient();
  const { data: note, error } = await service
    .from("photo_notes")
    .insert({
      photo_id: photoId,
      author_name: authorName,
      body,
      user_id: user?.id ?? null,
      guest_token_hash: guestToken ? hashGuestToken(guestToken) : null,
    })
    .select("id, photo_id, author_name, body, created_at, updated_at")
    .single();
  if (error) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/notes",
      error,
      "Unable to save note.",
      500,
    );
  }

  if (guestToken) {
    cookieStore.set(GUEST_TOKEN_COOKIE, guestToken, GUEST_TOKEN_COOKIE_OPTIONS);
  }

  return Response.json(
    { note: { ...note, canEdit: true, canDelete: true } },
    { status: 201 },
  );
}
