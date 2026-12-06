import { generatePresignedGetUrl } from "@/lib/r2";
import { getAccessibleChapter } from "@/lib/chapter-interactions";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await params;
  const { supabase, chapter } = await getAccessibleChapter(shareToken);
  if (!chapter) {
    return Response.json({ error: "Chapter not found." }, { status: 404 });
  }

  const [
    { data: chapterDetails, error: chapterError },
    { data: photos, error: photoError },
  ] = await Promise.all([
    supabase
      .from("chapters")
      .select("title")
      .eq("id", chapter.id)
      .maybeSingle(),
    supabase
      .from("photos")
      .select("original_key")
      .eq("chapter_id", chapter.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);
  if (chapterError || photoError) {
    return Response.json(
      { error: chapterError?.message ?? photoError?.message },
      { status: 500 },
    );
  }
  if (!chapterDetails) {
    return Response.json({ error: "Chapter not found." }, { status: 404 });
  }

  const downloadPhotos = await Promise.all(
    (photos ?? [])
      .filter((photo) => photo.original_key)
      .map(async (photo, index) => {
        const extension = photo.original_key!.split(".").pop()?.toLowerCase() || "jpg";
        const url = await generatePresignedGetUrl(photo.original_key!, 5 * 60);
        return {
          filename: `${String(index + 1).padStart(2, "0")}-photo.${extension}`,
          url,
        };
      }),
  );

  return Response.json({ title: chapterDetails.title, photos: downloadPhotos });
}
