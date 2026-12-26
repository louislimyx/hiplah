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
  const { error } = await supabase.rpc("set_chapter_cover", {
    p_chapter_id: chapter.id,
    p_photo_id: photoId,
  });
  if (error) return apiErrorResponse("api/dashboard/chapters/[id]/cover", error, "Request failed. Please try again.", 500);

  revalidatePath(`/dashboard/chapters/${chapter.id}`);
  revalidatePath("/dashboard");
  revalidatePath(`/c`, "layout");
  return Response.json({ photoId });
}
