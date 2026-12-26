import { apiErrorResponse } from "@/lib/apiError";
import { revalidatePath } from "next/cache";
import { getOwnedChapter, ownerErrorResponse } from "@/lib/chapter-owner";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { supabase, chapter, user } = await getOwnedChapter(id);
  if (!chapter) return ownerErrorResponse(Boolean(user));

  let input: { orderedPhotoIds?: unknown };
  try {
    input = (await request.json()) as { orderedPhotoIds?: unknown };
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (
    !Array.isArray(input.orderedPhotoIds) ||
    !input.orderedPhotoIds.every((photoId) => typeof photoId === "string") ||
    new Set(input.orderedPhotoIds).size !== input.orderedPhotoIds.length
  ) {
    return Response.json({ error: "Invalid photo order." }, { status: 400 });
  }

  const orderedPhotoIds = input.orderedPhotoIds as string[];
  const { data: photos, error } = await supabase
    .from("photos")
    .select("id")
    .eq("chapter_id", chapter.id);
  if (error) return apiErrorResponse("api/dashboard/chapters/[id]/photos/reorder", error, "Request failed. Please try again.", 500);

  const chapterPhotoIds = new Set((photos ?? []).map((photo) => photo.id));
  if (
    orderedPhotoIds.length !== chapterPhotoIds.size ||
    orderedPhotoIds.some((photoId) => !chapterPhotoIds.has(photoId))
  ) {
    return Response.json(
      { error: "Photo order must include every chapter photo." },
      { status: 400 },
    );
  }

  for (const [sortOrder, photoId] of orderedPhotoIds.entries()) {
    const { error: updateError } = await supabase
      .from("photos")
      .update({ sort_order: sortOrder })
      .eq("id", photoId)
      .eq("chapter_id", chapter.id);
    if (updateError) {
      return apiErrorResponse("api/dashboard/chapters/[id]/photos/reorder", updateError, "Request failed. Please try again.", 500);
    }
  }

  revalidatePath(`/dashboard/chapters/${chapter.id}`);
  revalidatePath(`/c`, "layout");
  return Response.json({ orderedPhotoIds });
}
