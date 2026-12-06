import { apiError, getAccessibleChapter } from "@/lib/chapter-interactions";

export async function DELETE(
  _request: Request,
  {
    params,
  }: {
    params: Promise<{ shareToken: string; noteId: string }>;
  },
) {
  const { shareToken, noteId } = await params;
  const { supabase, chapter, chapterIds, user } =
    await getAccessibleChapter(shareToken);
  if (!user) return apiError("Sign in to moderate notes.", 401);
  if (!chapter || chapter.owner_id !== user.id) {
    return apiError("You cannot moderate this chapter.", 403);
  }

  const { data: note, error: noteError } = await supabase
    .from("photo_notes")
    .select("id, photo_id")
    .eq("id", noteId)
    .maybeSingle();
  if (noteError) return apiError(noteError.message, 500);
  if (!note) return apiError("Note not found.", 404);
  const { data: photo, error: photoError } = await supabase
    .from("photos")
    .select("id")
    .eq("id", note.photo_id)
    .in("chapter_id", chapterIds)
    .maybeSingle();
  if (photoError) return apiError(photoError.message, 500);
  if (!photo) return apiError("Note not found.", 404);

  const { error } = await supabase
    .from("photo_notes")
    .delete()
    .eq("id", noteId);
  if (error) return apiError(error.message, 500);

  return Response.json({ deleted: true });
}
