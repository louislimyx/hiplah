import sharp from "sharp";
import { resolveChapterCover } from "@/lib/data/chapters";
import { getAccessibleChapter } from "@/lib/chapter-interactions";
import { getR2ObjectBuffer } from "@/lib/r2";
import { isLinkAccessible } from "@/lib/visibility";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await params;
  const { supabase, chapter, chapterIds, subchapters } =
    await getAccessibleChapter(shareToken);
  if (!chapter || !isLinkAccessible(chapter.visibility)) {
    return new Response("Not found", { status: 404 });
  }

  const allPhotosByChapter = await supabase
    .from("photos")
    .select("chapter_id, id, display_key, thumb_key, is_cover, sort_order, created_at")
    .in("chapter_id", chapterIds)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (allPhotosByChapter.error) {
    throw new Error(`Unable to load chapter cover: ${allPhotosByChapter.error.message}`);
  }
  const directPhotos = (allPhotosByChapter.data ?? []).filter(
    (photo) => photo.chapter_id === chapter.id,
  );
  const subchapterCovers: {
    sort_order: number;
    created_at: string;
    photos: NonNullable<typeof directPhotos>;
  }[] = subchapters.map((subchapter) => ({
    ...subchapter,
    photos: (allPhotosByChapter.data ?? []).filter(
      (photo) => photo.chapter_id === subchapter.id,
    ),
  }));
  const coverPhoto = resolveChapterCover(directPhotos, subchapterCovers);
  const coverKey = coverPhoto?.display_key ?? coverPhoto?.thumb_key;
  if (!coverKey) {
    return new Response("Not found", { status: 404 });
  }

  const coverBuffer = await getR2ObjectBuffer(coverKey);
  const jpegBuffer = await sharp(coverBuffer)
    .resize(1200, 630, { fit: "cover", position: "attention" })
    .jpeg({ quality: 82, progressive: true })
    .toBuffer();

  return new Response(jpegBuffer, {
    headers: {
      "Content-Type": "image/jpeg",
      "Cache-Control":
        "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800",
    },
  });
}
