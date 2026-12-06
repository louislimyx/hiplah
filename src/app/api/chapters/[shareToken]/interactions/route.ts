import { apiError, getAccessibleChapter, getReactionCounts } from "@/lib/chapter-interactions";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await params;
  const { supabase, chapter, chapterIds } = await getAccessibleChapter(shareToken);
  if (!chapter) return apiError("Chapter not found.", 404);

  const visitorId = new URL(request.url).searchParams.get("visitorId")?.trim();
  const { data: photos, error: photoError } = await supabase
    .from("photos")
    .select("id")
    .in("chapter_id", chapterIds)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (photoError) return apiError(photoError.message, 500);

  const photoIds = (photos ?? []).map((photo) => photo.id);
  if (photoIds.length === 0) {
    return Response.json({ reactions: {}, notes: {} });
  }

  const [reactions, notesResult] = await Promise.all([
    getReactionCounts(supabase, photoIds, visitorId),
    supabase
      .from("photo_notes")
      .select("id, photo_id, author_name, body, created_at")
      .in("photo_id", photoIds)
      .order("created_at", { ascending: true }),
  ]);
  if (notesResult.error) return apiError(notesResult.error.message, 500);

  const notes = Object.fromEntries(
    photoIds.map((photoId) => [
      photoId,
      (notesResult.data ?? []).filter((note) => note.photo_id === photoId),
    ]),
  );

  return Response.json({ reactions, notes });
}
