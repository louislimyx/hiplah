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
  if (chapter.parent_chapter_id) {
    return Response.json({ error: "Only parent chapters have subchapters." }, { status: 400 });
  }

  const input = (await request.json().catch(() => ({}))) as {
    orderedSubchapterIds?: unknown;
  };
  if (
    !Array.isArray(input.orderedSubchapterIds) ||
    !input.orderedSubchapterIds.every((item) => typeof item === "string")
  ) {
    return Response.json({ error: "Invalid subchapter order." }, { status: 400 });
  }
  const orderedIds = input.orderedSubchapterIds as string[];
  const { data: subchapters, error } = await supabase
    .from("chapters")
    .select("id")
    .eq("parent_chapter_id", chapter.id)
    .eq("owner_id", user.id);
  if (error) return apiErrorResponse("api/dashboard/chapters/[id]/subchapters/reorder", error, "Request failed. Please try again.", 500);
  const validIds = new Set((subchapters ?? []).map((item) => item.id));
  if (
    orderedIds.length !== validIds.size ||
    new Set(orderedIds).size !== orderedIds.length ||
    orderedIds.some((item) => !validIds.has(item))
  ) {
    return Response.json(
      { error: "Order must include every subchapter once." },
      { status: 400 },
    );
  }

  for (const [sortOrder, subchapterId] of orderedIds.entries()) {
    const { error: updateError } = await supabase
      .from("chapters")
      .update({ sort_order: sortOrder })
      .eq("id", subchapterId)
      .eq("parent_chapter_id", chapter.id)
      .eq("owner_id", user.id);
    if (updateError) {
      return apiErrorResponse("api/dashboard/chapters/[id]/subchapters/reorder", updateError, "Request failed. Please try again.", 500);
    }
  }

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/chapters/${chapter.id}`);
  return Response.json({ orderedSubchapterIds: orderedIds });
}
