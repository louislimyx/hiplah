import { revalidatePath } from "next/cache";
import { getOwnedChapter, ownerErrorResponse } from "@/lib/chapter-owner";
import { deleteR2Objects } from "@/lib/r2";

type ChapterUpdateInput = {
  title?: unknown;
  subtitle?: unknown;
  eventDate?: unknown;
  visibility?: unknown;
};

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { supabase, chapter, user } = await getOwnedChapter(id);
  if (!chapter) return ownerErrorResponse(Boolean(user));

  let input: ChapterUpdateInput;
  try {
    input = (await request.json()) as ChapterUpdateInput;
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const title = typeof input.title === "string" ? input.title.trim() : "";
  const subtitle =
    typeof input.subtitle === "string" ? input.subtitle.trim() : "";
  const eventDate =
    input.eventDate === null || input.eventDate === ""
      ? null
      : typeof input.eventDate === "string"
        ? input.eventDate.trim()
        : undefined;
  const visibility = mapVisibility(input.visibility);

  if (title.length < 1 || title.length > 120) {
    return Response.json(
      { error: "Title must be between 1 and 120 characters." },
      { status: 400 },
    );
  }
  if (subtitle.length > 300) {
    return Response.json(
      { error: "Subtitle must be 300 characters or fewer." },
      { status: 400 },
    );
  }
  if (eventDate !== null && !isValidDateString(eventDate)) {
    return Response.json(
      { error: "Enter a valid event date in YYYY-MM-DD format." },
      { status: 400 },
    );
  }
  if (!visibility) {
    return Response.json(
      { error: "Visibility must be Shareable or Private." },
      { status: 400 },
    );
  }

  const { data: updatedChapter, error } = await supabase
    .from("chapters")
    .update({
      title,
      subtitle: subtitle || null,
      event_date: eventDate,
      visibility,
    })
    .eq("id", chapter.id)
    .eq("owner_id", user.id)
    .select("*")
    .maybeSingle();
  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }
  if (!updatedChapter) {
    return Response.json(
      { error: "You cannot edit this chapter." },
      { status: 403 },
    );
  }

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/chapters/${chapter.id}`);
  revalidatePath("/c", "layout");
  return Response.json({ chapter: updatedChapter });
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  const { supabase, chapter, user } = await getOwnedChapter(id);
  if (!chapter) return ownerErrorResponse(Boolean(user));

  const { data: photos, error: photoError } = await supabase
    .from("photos")
    .select("original_key, display_key, thumb_key")
    .eq("chapter_id", chapter.id);
  if (photoError) {
    return Response.json({ error: photoError.message }, { status: 500 });
  }

  try {
    await deleteR2Objects(
      (photos ?? []).flatMap((photo) => [
        photo.original_key,
        photo.display_key,
        photo.thumb_key,
      ]),
    );
  } catch (error) {
    console.error("Chapter object deletion failed", error);
    return Response.json(
      { error: "Unable to delete the stored chapter files." },
      { status: 500 },
    );
  }

  const { error } = await supabase
    .from("chapters")
    .delete()
    .eq("id", chapter.id)
    .eq("owner_id", user.id);
  if (error) return Response.json({ error: error.message }, { status: 500 });

  revalidatePath("/dashboard");
  return Response.json({ deleted: true });
}

function mapVisibility(value: unknown): "link_only" | "private" | null {
  if (value === "Shareable" || value === "link_only") return "link_only";
  if (value === "Private" || value === "private") return "private";
  return null;
}

function isValidDateString(value: string | undefined): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().startsWith(value);
}
