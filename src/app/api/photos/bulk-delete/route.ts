import { apiErrorResponse } from "@/lib/apiError";
import { revalidatePath } from "next/cache";
import { fetchRowsInChunks } from "@/lib/data/chapters";
import { isUuid } from "@/lib/plans";
import { deleteR2ObjectsInBatches } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";

const MAX_BULK_PHOTO_DELETE = 200;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  let input: { chapterId?: unknown; photoIds?: unknown };
  try {
    input = (await request.json()) as {
      chapterId?: unknown;
      photoIds?: unknown;
    };
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const chapterId =
    typeof input.chapterId === "string" ? input.chapterId.trim() : "";
  if (!isUuid(chapterId)) {
    return Response.json({ error: "Invalid chapter ID." }, { status: 400 });
  }

  if (!Array.isArray(input.photoIds)) {
    return Response.json(
      { error: "Select at least one photo to delete." },
      { status: 400 },
    );
  }

  const uniquePhotoIds = [
    ...new Set(
      input.photoIds
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim()),
    ),
  ];

  if (
    uniquePhotoIds.length === 0 ||
    uniquePhotoIds.some((id) => !isUuid(id))
  ) {
    return Response.json(
      { error: "Invalid photo IDs provided." },
      { status: 400 },
    );
  }

  if (uniquePhotoIds.length > MAX_BULK_PHOTO_DELETE) {
    return Response.json(
      {
        error: `You can delete up to ${MAX_BULK_PHOTO_DELETE} photos per request.`,
      },
      { status: 400 },
    );
  }

  const { data: chapter, error: chapterError } = await supabase
    .from("chapters")
    .select("id, parent_chapter_id")
    .eq("id", chapterId)
    .eq("owner_id", user.id)
    .maybeSingle();

  if (chapterError) {
    return apiErrorResponse("api/photos/bulk-delete", chapterError, "Request failed. Please try again.", 500);
  }
  if (!chapter) {
    return Response.json(
      { error: "You do not have access to this chapter." },
      { status: 403 },
    );
  }

  const { data: verifiedPhotos, error: photoQueryError } =
    await fetchRowsInChunks<{
      id: string;
      original_key: string | null;
      display_key: string | null;
      thumb_key: string | null;
      video_key: string | null;
      file_size_bytes: number | null;
      video_size_bytes: number | null;
      is_cover: boolean;
    }>(uniquePhotoIds, (chunk, from, to) =>
      supabase
        .from("photos")
        .select(
          "id, original_key, display_key, thumb_key, video_key, file_size_bytes, video_size_bytes, is_cover",
          { count: "exact" },
        )
        .eq("chapter_id", chapter.id)
        .in("id", chunk)
        .order("id", { ascending: true })
        .range(from, to),
    );

  if (photoQueryError) {
    return apiErrorResponse("api/photos/bulk-delete", photoQueryError, "Request failed. Please try again.", 500);
  }

  if (verifiedPhotos.length === 0) {
    return Response.json({
      deletedIds: [],
      deletedCount: 0,
      freedBytes: 0,
      newCoverPhotoId: null,
    });
  }

  const verifiedIds = verifiedPhotos.map((photo) => photo.id);
  const deletedCover = verifiedPhotos.some((photo) => photo.is_cover);
  const freedBytes = verifiedPhotos.reduce(
    (sum, photo) =>
      sum + Number(photo.file_size_bytes ?? 0) + Number(photo.video_size_bytes ?? 0),
    0,
  );
  const r2Keys = verifiedPhotos.flatMap((photo) => [
    photo.original_key,
    photo.display_key,
    photo.thumb_key,
    photo.video_key,
  ]);

  const { error: deleteError } = await supabase
    .from("photos")
    .delete()
    .eq("chapter_id", chapter.id)
    .in("id", verifiedIds);

  if (deleteError) {
    return apiErrorResponse("api/photos/bulk-delete", deleteError, "Request failed. Please try again.", 500);
  }

  let newCoverPhotoId: string | null = null;
  if (deletedCover) {
    const { data: nextCover, error: nextCoverError } = await supabase
      .from("photos")
      .select("id")
      .eq("chapter_id", chapter.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(1)
      .maybeSingle();

    if (nextCoverError) {
      console.error("Next cover lookup failed", nextCoverError);
    } else if (nextCover?.id) {
      const { error: promoteError } = await supabase.rpc("set_chapter_cover", {
        p_chapter_id: chapter.id,
        p_photo_id: nextCover.id,
      });
      if (promoteError) {
        console.error("Cover promotion failed", promoteError);
      } else {
        newCoverPhotoId = nextCover.id;
      }
    }
  }

  await deleteR2ObjectsInBatches(r2Keys);

  revalidatePath("/dashboard");
  revalidatePath(`/dashboard/chapters/${chapter.parent_chapter_id ?? chapter.id}`);
  revalidatePath("/c", "layout");

  return Response.json({
    deletedIds: verifiedIds,
    deletedCount: verifiedIds.length,
    freedBytes,
    newCoverPhotoId,
  });
}
