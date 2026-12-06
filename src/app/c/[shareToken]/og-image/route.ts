import sharp from "sharp";
import { getR2ObjectBuffer } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ shareToken: string }> },
) {
  const { shareToken } = await params;
  const supabase = await createClient();
  const { data: chapter, error: chapterError } = await supabase
    .from("chapters")
    .select("id, visibility, cover_photo_id")
    .eq("share_token", shareToken)
    .maybeSingle();

  if (chapterError) {
    throw new Error(`Unable to load chapter preview: ${chapterError.message}`);
  }
  if (!chapter || chapter.visibility !== "link_only") {
    return new Response("Not found", { status: 404 });
  }

  const { data: photos, error: photoError } = await supabase
    .from("photos")
    .select("id, display_key, thumb_key")
    .eq("chapter_id", chapter.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (photoError) {
    throw new Error(`Unable to load chapter cover: ${photoError.message}`);
  }

  const coverPhoto =
    photos?.find((photo) => photo.id === chapter.cover_photo_id) ?? photos?.[0];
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
