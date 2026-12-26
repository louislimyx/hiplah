import { apiErrorResponse } from "@/lib/apiError";
import { connection } from "next/server";
import { NextResponse } from "next/server";
import { resolveChapterDownloadAccess } from "@/lib/chapter-downloads";
import { generateOriginalDownloadUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import { isLinkAccessible } from "@/lib/visibility";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ photoId: string }> },
) {
  await connection();

  const { photoId } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const { data: photo, error: photoError } = await supabase
    .from("photos")
    .select("id, chapter_id, original_key")
    .eq("id", photoId)
    .maybeSingle();
  if (photoError) {
    return apiErrorResponse("api/photos/[photoId]/download", photoError, "Request failed. Please try again.", 500);
  }
  if (!photo?.original_key) {
    return NextResponse.json({ error: "Original photo not found." }, { status: 404 });
  }

  const { data: chapter, error: chapterError } = await supabase
    .from("chapters")
    .select(
      "visibility, owner_id, parent_chapter_id, allow_downloads",
    )
    .eq("id", photo.chapter_id)
    .maybeSingle();
  if (chapterError) {
    return apiErrorResponse("api/photos/[photoId]/download", chapterError, "Request failed. Please try again.", 500);
  }
  if (
    !chapter ||
    (!isLinkAccessible(chapter.visibility) && chapter.owner_id !== user?.id)
  ) {
    return NextResponse.json({ error: "Photo unavailable." }, { status: 403 });
  }

  let downloadAccess;
  try {
    downloadAccess = await resolveChapterDownloadAccess(
      supabase,
      chapter,
      user?.id,
    );
  } catch (error) {
    return apiErrorResponse("api/photos/[photoId]/download", error, "Unable to check chapter download setting.", 500);
  }
  if (!downloadAccess.canDownload) {
    return NextResponse.json(
      { error: "Downloads are disabled for this chapter." },
      { status: 403 },
    );
  }

  const extension = photo.original_key.split(".").at(-1) ?? "jpg";
  const downloadUrl = await generateOriginalDownloadUrl(
    photo.original_key,
    `hiplah-${photo.id}.${extension}`,
  );
  return NextResponse.redirect(downloadUrl, 307);
}
