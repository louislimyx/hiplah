"use server";

import { revalidatePath } from "next/cache";
import { deleteR2Objects } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";

export async function updatePhotoCaption(
  photoId: string,
  chapterId: string,
  caption: string,
) {
  const user = await getSignedInUser();
  const supabase = await createClient();
  if (!(await ownsChapter(supabase, chapterId, user.id))) {
    return { error: "Chapter not found." };
  }

  const { error } = await supabase
    .from("photos")
    .update({ caption: caption.trim().slice(0, 500) })
    .eq("id", photoId)
    .eq("chapter_id", chapterId);
  if (error) return { error: error.message };

  revalidateBuilder(chapterId);
  return { error: null };
}

export async function movePhoto(
  photoId: string,
  chapterId: string,
  direction: "up" | "down",
) {
  const user = await getSignedInUser();
  const supabase = await createClient();
  if (!(await ownsChapter(supabase, chapterId, user.id))) {
    return { error: "Chapter not found." };
  }

  const { data: photos, error: listError } = await supabase
    .from("photos")
    .select("id, sort_order")
    .eq("chapter_id", chapterId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (listError) return { error: listError.message };

  const currentIndex = photos.findIndex((photo) => photo.id === photoId);
  const targetIndex = currentIndex + (direction === "up" ? -1 : 1);
  if (
    currentIndex < 0 ||
    targetIndex < 0 ||
    targetIndex >= photos.length
  ) {
    return { error: "Photo is already at the edge of the chapter." };
  }

  const current = photos[currentIndex];
  const target = photos[targetIndex];
  const [currentUpdate, targetUpdate] = await Promise.all([
    supabase.from("photos").update({ sort_order: target.sort_order }).eq("id", current.id),
    supabase.from("photos").update({ sort_order: current.sort_order }).eq("id", target.id),
  ]);
  if (currentUpdate.error || targetUpdate.error) {
    return { error: currentUpdate.error?.message ?? targetUpdate.error?.message ?? "Unable to reorder photos." };
  }

  revalidateBuilder(chapterId);
  return { error: null };
}

export async function deletePhoto(photoId: string, chapterId: string) {
  const user = await getSignedInUser();
  const supabase = await createClient();
  if (!(await ownsChapter(supabase, chapterId, user.id))) {
    return { error: "Chapter not found." };
  }

  const { data: photo, error: readError } = await supabase
    .from("photos")
    .select("original_key, display_key, thumb_key, video_key")
    .eq("id", photoId)
    .eq("chapter_id", chapterId)
    .maybeSingle();
  if (readError) return { error: readError.message };
  if (!photo) return { error: "Photo not found." };

  const objectKeys = [
    photo.original_key,
    photo.display_key,
    photo.thumb_key,
    photo.video_key,
  ].filter((key): key is string => Boolean(key));

  try {
    await deleteR2Objects(objectKeys);
  } catch (error) {
    console.error("Photo object deletion failed", error);
    return { error: "Unable to delete the stored photo files." };
  }

  const { error } = await supabase
    .from("photos")
    .delete()
    .eq("id", photoId)
    .eq("chapter_id", chapterId);
  if (error) return { error: error.message };

  revalidateBuilder(chapterId);
  return { error: null };
}

async function getSignedInUser() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) throw new Error("Unauthorized.");
  return user;
}

async function ownsChapter(
  supabase: Awaited<ReturnType<typeof createClient>>,
  chapterId: string,
  userId: string,
) {
  const { data } = await supabase
    .from("chapters")
    .select("id")
    .eq("id", chapterId)
    .eq("owner_id", userId)
    .maybeSingle();
  return Boolean(data);
}

function revalidateBuilder(chapterId: string) {
  revalidatePath(`/dashboard/chapters/${chapterId}`);
  revalidatePath("/c", "layout");
}
