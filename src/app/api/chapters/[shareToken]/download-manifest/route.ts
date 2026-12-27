import { apiErrorResponse } from "@/lib/apiError";
import { generatePresignedGetUrl } from "@/lib/r2";
import { resolveChapterDownloadAccess } from "@/lib/chapter-downloads";
import { getAccessibleChapter } from "@/lib/chapter-interactions";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await params;
  const { supabase, chapter, subchapters, chapterIds, user } =
    await getAccessibleChapter(shareToken);
  if (!chapter) {
    return Response.json({ error: "Chapter not found." }, { status: 404 });
  }
  let downloadAccess;
  try {
    downloadAccess = await resolveChapterDownloadAccess(
      supabase,
      chapter,
      user?.id,
    );
  } catch (error) {
    return apiErrorResponse("api/chapters/[shareToken]/download-manifest", error, "Unable to check chapter download setting.", 500);
  }
  if (!downloadAccess.canDownload) {
    return Response.json(
      { error: "Downloads are disabled for this chapter." },
      { status: 403 },
    );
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
      .select("chapter_id, original_key, video_key, media_type")
      .in("chapter_id", chapterIds)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
  ]);
  if (chapterError || photoError) {
    return apiErrorResponse(
      "api/chapters/[shareToken]/download-manifest",
      chapterError ?? photoError,
      "Unable to build download manifest.",
      500,
    );
  }
  if (!chapterDetails) {
    return Response.json({ error: "Chapter not found." }, { status: 404 });
  }

  const downloadPhotos = await Promise.all(
    (photos ?? [])
      .filter((photo) =>
        photo.media_type === "video"
          ? Boolean(photo.video_key ?? photo.original_key)
          : Boolean(photo.original_key),
      )
      .map(async (photo) => {
        const downloadKey =
          photo.media_type === "video"
            ? (photo.video_key ?? photo.original_key)!
            : photo.original_key!;
        const isVideo = photo.media_type === "video";
        const extension =
          downloadKey.split(".").pop()?.toLowerCase() || (isVideo ? "mp4" : "jpg");
        const url = await generatePresignedGetUrl(downloadKey, 5 * 60);
        const subchapterIndex = subchapters.findIndex(
          (subchapter) => subchapter.id === photo.chapter_id,
        );
        const chapterPhotos = (photos ?? []).filter(
          (item) => item.chapter_id === photo.chapter_id,
        );
        const photoIndex = chapterPhotos.indexOf(photo) + 1;
        const prefix = `${String(photoIndex).padStart(2, "0")}-${isVideo ? "video" : "photo"}`;
        const folder =
          subchapterIndex >= 0
            ? `${String(subchapterIndex + 1).padStart(2, "0")}-${sanitizePathPart(
                subchapters[subchapterIndex].title,
              )}/`
            : "";
        return {
          filename: `${folder}${prefix}.${extension}`,
          url,
        };
      }),
  );

  return Response.json({ title: chapterDetails.title, photos: downloadPhotos });
}

function sanitizePathPart(value: string) {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "")
      .slice(0, 60) || "subchapter"
  );
}
