import { apiErrorResponse } from "@/lib/apiError";
import { revalidatePath } from "next/cache";
import { fetchRowsInChunks } from "@/lib/data/chapters";
import { isUuid } from "@/lib/plans";
import { deleteR2ObjectsInBatches } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";

const MAX_BULK_CHAPTER_DELETE = 50;

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  let input: { chapterIds?: unknown };
  try {
    input = (await request.json()) as { chapterIds?: unknown };
  } catch {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  if (!Array.isArray(input.chapterIds)) {
    return Response.json(
      { error: "Select at least one chapter to delete." },
      { status: 400 },
    );
  }

  const uniqueChapterIds = [
    ...new Set(
      input.chapterIds
        .filter((value): value is string => typeof value === "string")
        .map((value) => value.trim()),
    ),
  ];

  if (
    uniqueChapterIds.length === 0 ||
    uniqueChapterIds.some((id) => !isUuid(id))
  ) {
    return Response.json(
      { error: "Invalid chapter IDs provided." },
      { status: 400 },
    );
  }

  if (uniqueChapterIds.length > MAX_BULK_CHAPTER_DELETE) {
    return Response.json(
      {
        error: `You can delete up to ${MAX_BULK_CHAPTER_DELETE} chapters per request.`,
      },
      { status: 400 },
    );
  }

  const { data: ownedTargets, error: targetError } = await supabase
    .from("chapters")
    .select("id, parent_chapter_id")
    .eq("owner_id", user.id)
    .in("id", uniqueChapterIds);

  if (targetError) {
    return apiErrorResponse("api/chapters/bulk-delete", targetError, "Request failed. Please try again.", 500);
  }

  const verifiedTargets = ownedTargets ?? [];
  if (verifiedTargets.length === 0) {
    return Response.json({
      deletedIds: [],
      deletedSubchapterCount: 0,
      deletedPhotoCount: 0,
      freedBytes: 0,
    });
  }

  const verifiedTargetIds = verifiedTargets.map((item) => item.id);
  const topLevelIds = verifiedTargets
    .filter((item) => item.parent_chapter_id === null)
    .map((item) => item.id);
  const directSubchapterIds = verifiedTargets
    .filter((item) => item.parent_chapter_id !== null)
    .map((item) => item.id);
  const affectedParentIds = [
    ...new Set(
      verifiedTargets
        .map((item) => item.parent_chapter_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];

  let nestedChildIds: string[] = [];
  if (topLevelIds.length > 0) {
    const { data: nestedChildren, error: childError } = await supabase
      .from("chapters")
      .select("id")
      .eq("owner_id", user.id)
      .in("parent_chapter_id", topLevelIds);

    if (childError) {
      return apiErrorResponse("api/chapters/bulk-delete", childError, "Request failed. Please try again.", 500);
    }
    nestedChildIds = (nestedChildren ?? []).map((item) => item.id);
  }

  const allAffectedChapterIds = [
    ...new Set([...verifiedTargetIds, ...nestedChildIds]),
  ];
  const allDeletedSubchapterIds = new Set([
    ...directSubchapterIds,
    ...nestedChildIds,
  ]);

  const { data: photos, error: photoError } = await fetchRowsInChunks<{
    original_key: string | null;
    display_key: string | null;
    thumb_key: string | null;
    video_key: string | null;
    file_size_bytes: number | null;
    video_size_bytes: number | null;
  }>(allAffectedChapterIds, (chunk, from, to) =>
    supabase
      .from("photos")
      .select(
        "original_key, display_key, thumb_key, video_key, file_size_bytes, video_size_bytes",
        {
          count: "exact",
        },
      )
      .in("chapter_id", chunk)
      .order("id", { ascending: true })
      .range(from, to),
  );

  if (photoError) {
    return apiErrorResponse("api/chapters/bulk-delete", photoError, "Request failed. Please try again.", 500);
  }

  const freedBytes = photos.reduce(
    (sum, photo) =>
      sum + Number(photo.file_size_bytes ?? 0) + Number(photo.video_size_bytes ?? 0),
    0,
  );
  const r2Keys = photos.flatMap((photo) => [
    photo.original_key,
    photo.display_key,
    photo.thumb_key,
    photo.video_key,
  ]);

  // Postgres cascades child subchapters/photos and ON DELETE SET NULL unlinks
  // trip_plans.chapter_id and trip_plan_days.linked_subchapter_id safely.
  const { error: deleteError } = await supabase
    .from("chapters")
    .delete()
    .eq("owner_id", user.id)
    .in("id", verifiedTargetIds);

  if (deleteError) {
    return apiErrorResponse("api/chapters/bulk-delete", deleteError, "Request failed. Please try again.", 500);
  }

  await deleteR2ObjectsInBatches(r2Keys);

  revalidatePath("/dashboard");
  revalidatePath("/dashboard/plans");
  revalidatePath("/c", "layout");
  for (const parentId of affectedParentIds) {
    revalidatePath(`/dashboard/chapters/${parentId}`);
  }

  return Response.json({
    deletedIds: verifiedTargetIds,
    deletedSubchapterCount: allDeletedSubchapterIds.size,
    deletedPhotoCount: photos.length,
    freedBytes,
  });
}
