import { apiErrorResponse } from "@/lib/apiError";
import { revalidatePath } from "next/cache";
import { getOwnedChapter, ownerErrorResponse } from "@/lib/chapter-owner";
import { deleteR2Objects } from "@/lib/r2";

type PhotoRouteContext = {
  params: Promise<{ id: string; photoId: string }>;
};

export async function PATCH(request: Request, { params }: PhotoRouteContext) {
  const { id, photoId } = await params;
  const { supabase, chapter, user } = await getOwnedChapter(id);
  if (!chapter) return ownerErrorResponse(Boolean(user));

  let input: { caption?: unknown };
  try {
    input = (await request.json()) as { caption?: unknown };
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (
    input.caption !== null &&
    (typeof input.caption !== "string" || input.caption.length > 500)
  ) {
    return Response.json(
      { error: "Caption must be 500 characters or fewer." },
      { status: 400 },
    );
  }

  const caption =
    input.caption === null
      ? null
      : (input.caption as string | undefined)?.trim() || null;
  const { data: photo, error } = await supabase
    .from("photos")
    .update({ caption })
    .eq("id", photoId)
    .eq("chapter_id", chapter.id)
    .select("*")
    .maybeSingle();
  if (error) return apiErrorResponse("api/dashboard/chapters/[id]/photos/[photoId]", error, "Request failed. Please try again.", 500);
  if (!photo) return Response.json({ error: "Photo not found." }, { status: 404 });

  revalidatePath(`/dashboard/chapters/${chapter.id}`);
  revalidatePath(`/c`, "layout");
  return Response.json({ photo });
}

export async function DELETE(_request: Request, { params }: PhotoRouteContext) {
  const { id, photoId } = await params;
  const { supabase, chapter, user } = await getOwnedChapter(id);
  if (!chapter) return ownerErrorResponse(Boolean(user));

  const { data: photo, error: photoError } = await supabase
    .from("photos")
    .select("original_key, display_key, thumb_key, video_key")
    .eq("id", photoId)
    .eq("chapter_id", chapter.id)
    .maybeSingle();
  if (photoError) {
    return apiErrorResponse("api/dashboard/chapters/[id]/photos/[photoId]", photoError, "Request failed. Please try again.", 500);
  }
  if (!photo) return Response.json({ error: "Photo not found." }, { status: 404 });

  try {
    await deleteR2Objects([
      photo.original_key,
      photo.display_key,
      photo.thumb_key,
      photo.video_key,
    ]);
  } catch (error) {
    console.error("Photo object deletion failed", error);
    return Response.json(
      { error: "Unable to delete the stored photo files." },
      { status: 500 },
    );
  }

  const { error } = await supabase
    .from("photos")
    .delete()
    .eq("id", photoId)
    .eq("chapter_id", chapter.id);
  if (error) return apiErrorResponse("api/dashboard/chapters/[id]/photos/[photoId]", error, "Request failed. Please try again.", 500);

  revalidatePath(`/dashboard/chapters/${chapter.id}`);
  revalidatePath("/dashboard");
  revalidatePath(`/c`, "layout");
  return Response.json({ deleted: true });
}
