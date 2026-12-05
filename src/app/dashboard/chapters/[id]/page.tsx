import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import ChapterBuilder, { type BuilderPhoto } from "./ChapterBuilder";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];

export default function ChapterBuilderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening chapter builder...</main>}>
      <BuilderContent params={params} />
    </Suspense>
  );
}

async function BuilderContent({
  params,
}: {
  params: Promise<{ id: string }>;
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

  return <ChapterBuilder chapter={chapter as ChapterRow} photos={signedPhotos} />;
}
