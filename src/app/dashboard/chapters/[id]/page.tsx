import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import {
  BUILDER_PHOTO_COLUMNS,
  CHAPTER_COLUMNS,
  fetchRowsInChunks,
  groupBy,
  resolveChapterCover,
} from "@/lib/data/chapters";
import ChapterBuilder, {
  type BuilderPhoto,
  type BuilderSubchapter,
} from "./ChapterBuilder";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type BuilderPhotoRow = Omit<BuilderPhoto, "thumbUrl">;

export default function ChapterBuilderPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening chapter builder...</main>}>
      <BuilderContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function BuilderContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string }>;
}) {
  await connection();
  const { id } = await params;

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const { data: chapter, error: chapterError } = await supabase
    .from("chapters")
    .select(CHAPTER_COLUMNS)
    .eq("id", id)
    .eq("owner_id", user.id)
    .maybeSingle();
  if (chapterError) throw new Error(`Unable to load chapter: ${chapterError.message}`);
  if (!chapter) notFound();
  if (chapter.parent_chapter_id) {
    redirect(
      `/dashboard/chapters/${chapter.parent_chapter_id}?section=${chapter.id}`,
    );
  }
  const { data: profile, error: profileError } = await supabase
    .from("profiles")
    .select("username, favorite_countries")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    throw new Error(`Unable to load profile: ${profileError.message}`);
  }

  const { data: photos, error: photoError } = await supabase
    .from("photos")
    .select(BUILDER_PHOTO_COLUMNS)
    .eq("chapter_id", id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (photoError) throw new Error(`Unable to load chapter photos: ${photoError.message}`);

  const signedPhotos = await signBuilderPhotos(photos ?? []);

  const { data: subchapters, error: subchapterError } = await supabase
    .from("chapters")
    .select(CHAPTER_COLUMNS)
    .eq("parent_chapter_id", chapter.id)
    .eq("owner_id", user.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (subchapterError) {
    throw new Error(`Unable to load subchapters: ${subchapterError.message}`);
  }

  const { data: subchapterPhotoRows, error: subPhotoError } =
    await fetchRowsInChunks<BuilderPhotoRow>(
      (subchapters ?? []).map((subchapter) => subchapter.id),
      (chunk, from, to) =>
        supabase
          .from("photos")
          .select(BUILDER_PHOTO_COLUMNS, { count: "exact" })
          .in("chapter_id", chunk)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
    );
  if (subPhotoError) {
    throw new Error(`Unable to load subchapter photos: ${subPhotoError.message}`);
  }
  const photosBySubchapter = groupBy(
    subchapterPhotoRows,
    (photo) => photo.chapter_id,
  );

  const builderSubchapters: BuilderSubchapter[] = await Promise.all(
    (subchapters ?? []).map(async (subchapter) => {
      const subchapterPhotos = photosBySubchapter.get(subchapter.id) ?? [];
      const cover = resolveChapterCover(subchapterPhotos);
      return {
        ...subchapter,
        photoCount: subchapterPhotos.length,
        photos: await signBuilderPhotos(subchapterPhotos),
        coverUrl: cover?.thumb_key
          ? await generateMediaUrl(cover.thumb_key)
          : cover?.src ?? null,
      };
    }),
  );

  return (
    <ChapterBuilder
      chapter={chapter as ChapterRow}
      photos={signedPhotos}
      parent={null}
      subchapters={builderSubchapters}
      profileUsername={profile?.username ?? null}
      initialFavoriteCountries={profile?.favorite_countries ?? []}
      initialSection={(await searchParams).section}
    />
  );
}

function signBuilderPhotos(photos: BuilderPhotoRow[]): Promise<BuilderPhoto[]> {
  return Promise.all(
    photos.map(async (photo) => ({
      ...photo,
      thumbUrl:
        (photo.thumb_key && (await generateMediaUrl(photo.thumb_key))) ||
        (photo.display_key && (await generateMediaUrl(photo.display_key))) ||
        photo.src,
    })),
  );
}
