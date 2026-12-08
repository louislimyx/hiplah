import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import { resolveChapterCover } from "@/lib/data/chapters";
import ChapterBuilder, {
  type BuilderPhoto,
  type BuilderSubchapter,
} from "./ChapterBuilder";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];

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
    .select("*")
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
    .select("username")
    .eq("id", user.id)
    .maybeSingle();
  if (profileError) {
    throw new Error(`Unable to load profile: ${profileError.message}`);
  }

  const { data: photos, error: photoError } = await supabase
    .from("photos")
    .select("*")
    .eq("chapter_id", id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (photoError) throw new Error(`Unable to load chapter photos: ${photoError.message}`);

  const signedPhotos: BuilderPhoto[] = await Promise.all(
    (photos ?? []).map(async (photo) => ({
      ...photo,
      thumbUrl:
        (photo.thumb_key && await generateMediaUrl(photo.thumb_key)) ||
        (photo.display_key && await generateMediaUrl(photo.display_key)) ||
        photo.src,
    })),
  );

  const [{ data: parent }, { data: subchapters, error: subchapterError }] =
    await Promise.all([
      chapter.parent_chapter_id
        ? supabase
            .from("chapters")
            .select("id, title")
            .eq("id", chapter.parent_chapter_id)
            .eq("owner_id", user.id)
            .maybeSingle()
        : Promise.resolve({ data: null }),
      supabase
        .from("chapters")
        .select("*")
        .eq("parent_chapter_id", chapter.id)
        .eq("owner_id", user.id)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true }),
    ]);
  if (subchapterError) {
    throw new Error(`Unable to load subchapters: ${subchapterError.message}`);
  }

  const builderSubchapters: BuilderSubchapter[] = await Promise.all(
    (subchapters ?? []).map(async (subchapter) => {
      const { data: subchapterPhotos, error: subPhotoError } = await supabase
        .from("photos")
        .select("*")
        .eq("chapter_id", subchapter.id)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (subPhotoError) {
        throw new Error(`Unable to load subchapter photos: ${subPhotoError.message}`);
      }
      const cover = resolveChapterCover(subchapterPhotos ?? []);
      const signedSubPhotos: BuilderPhoto[] = await Promise.all(
        (subchapterPhotos ?? []).map(async (photo) => ({
          ...photo,
          thumbUrl:
            (photo.thumb_key && await generateMediaUrl(photo.thumb_key)) ||
            (photo.display_key && await generateMediaUrl(photo.display_key)) ||
            photo.src,
        })),
      );
      return {
        ...subchapter,
        photoCount: subchapterPhotos?.length ?? 0,
        photos: signedSubPhotos,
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
      parent={parent}
      subchapters={builderSubchapters}
      profileUsername={profile?.username ?? null}
      initialSection={(await searchParams).section}
    />
  );
}
