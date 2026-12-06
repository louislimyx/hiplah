import { revalidatePath } from "next/cache";
import { getOwnedChapter, ownerErrorResponse } from "@/lib/chapter-owner";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { supabase, chapter, user } = await getOwnedChapter(id);
  if (!chapter) return ownerErrorResponse(Boolean(user));

  let input: { photoId?: unknown };
  try {
    input = (await request.json()) as { photoId?: unknown };
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (typeof input.photoId !== "string" || !input.photoId.trim()) {
    return Response.json({ error: "Choose a cover photo." }, { status: 400 });
  }

  const photoId = input.photoId.trim();
  const { data: photo, error: photoError } = await supabase
    .from("photos")
    .select("id")
    .eq("id", photoId)
    .eq("chapter_id", chapter.id)
    .maybeSingle();
  if (photoError) {
    return Response.json({ error: photoError.message }, { status: 500 });
  }
  if (!photo) return Response.json({ error: "Photo not found." }, { status: 404 });

  const { error } = await supabase
    .from("chapters")
    .update({ cover_photo_id: photo.id })
    .eq("id", chapter.id);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  revalidatePath(`/dashboard/chapters/${chapter.id}`);
  revalidatePath("/dashboard");
  revalidatePath(`/c`, "layout");
  return Response.json({ photoId: photo.id });
}
