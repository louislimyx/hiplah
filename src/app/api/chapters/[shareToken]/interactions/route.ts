import { apiErrorResponse } from "@/lib/apiError";
import { apiError, getAccessibleChapter, getReactionCounts } from "@/lib/chapter-interactions";
import {
  GUEST_TOKEN_COOKIE,
  hashGuestToken,
} from "@/lib/guestToken";
import { cookies } from "next/headers";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await params;
  const { supabase, chapter, chapterIds } =
    await getAccessibleChapter(shareToken);
  if (!chapter) return apiError("Chapter not found.", 404);

  const visitorId = new URL(request.url).searchParams.get("visitorId")?.trim();
  const { data: photos, error: photoError } = await supabase
    .from("photos")
    .select("id")
    .in("chapter_id", chapterIds)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (photoError) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/interactions",
      photoError,
      "Unable to load interactions.",
      500,
    );
  }

  const photoIds = (photos ?? []).map((photo) => photo.id);
  if (photoIds.length === 0) {
    return Response.json({ reactions: {}, notes: {} });
  }

  const guestToken = (await cookies()).get(GUEST_TOKEN_COOKIE)?.value;
  const [reactions, notesResult] = await Promise.all([
    getReactionCounts(supabase, photoIds, visitorId),
    supabase.rpc("get_photo_notes_with_permissions", {
      p_photo_ids: photoIds,
      p_guest_token_hash: guestToken ? hashGuestToken(guestToken) : null,
    }),
  ]);
  if (notesResult.error) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/interactions",
      notesResult.error,
      "Unable to load interactions.",
      500,
    );
  }

  const notes = Object.fromEntries(
    photoIds.map((photoId) => [
      photoId,
      (notesResult.data ?? [])
        .filter((note) => note.photo_id === photoId)
        .map((note) => ({
          id: note.id,
          photo_id: note.photo_id,
          author_name: note.author_name,
          body: note.body,
          created_at: note.created_at,
          updated_at: note.updated_at,
          canEdit: note.can_edit,
          canDelete: note.can_delete,
        })),
    ]),
  );

  return Response.json({ reactions, notes });
}
