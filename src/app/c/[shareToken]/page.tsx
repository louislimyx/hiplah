import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import ChapterViewer from "@/components/ChapterViewer";
import Header from "@/components/Header";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import type { Chapter, Photo, Reaction } from "@/types/chapter";
import type { Database } from "@/types/database";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type PhotoRow = Database["public"]["Tables"]["photos"]["Row"];
const reactionChoices = ["❤️", "🔥", "✨", "👏"];

export async function generateMetadata({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}): Promise<Metadata> {
  const { shareToken } = await params;
  const supabase = await createClient();
  const { data: chapter, error: chapterError } = await supabase
    .from("chapters")
    .select("id, title, subtitle, visibility")
    .eq("share_token", shareToken)
    .maybeSingle();

  if (chapterError) {
    throw new Error(`Unable to load chapter metadata: ${chapterError.message}`);
  }
  if (!chapter || chapter.visibility !== "link_only") {
    return {
      title: "Private Chapter — hiplah",
      description: "This chapter is private.",
      robots: { index: false, follow: false },
    };
  }
  const { data: photos, error: photoError } = await supabase
    .from("photos")
    .select("id")
    .eq("chapter_id", chapter.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true })
    .limit(1);

  if (photoError) {
    throw new Error(`Unable to load chapter preview: ${photoError.message}`);
  }

  const description =
    chapter.subtitle?.trim().slice(0, 160) ||
    "View this HD photo chapter on hiplah.";
  const imageUrl = photos && photos.length > 0
    ? `/c/${shareToken}/og-image`
    : undefined;

  return {
    title: `${chapter.title} — hiplah`,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title: chapter.title,
      description,
      type: "website",
      url: `/c/${shareToken}`,
      siteName: "hiplah",
      images: imageUrl
        ? [{ url: imageUrl, width: 1200, height: 630, alt: chapter.title }]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: chapter.title,
      description,
      images: imageUrl ? [imageUrl] : undefined,
    },
  };
}

export default function SharedChapterPage({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening chapter...</main>}>
      <SharedChapterContent params={params} />
    </Suspense>
  );
}

async function SharedChapterContent({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}) {
  await connection();

  const { shareToken } = await params;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();

  const { data: chapterRow, error: chapterError } = await supabase
    .from("chapters")
    .select("*")
    .eq("share_token", shareToken)
    .maybeSingle();

  if (chapterError) throw new Error(`Unable to load chapter: ${chapterError.message}`);
  if (!chapterRow) notFound();

  const { data: photoRows, error: photoError } = await supabase
    .from("photos")
    .select("*")
    .eq("chapter_id", chapterRow.id)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (photoError) throw new Error(`Unable to load photos: ${photoError.message}`);

  const viewerChapter = await toViewerChapter(chapterRow, photoRows ?? []);
  return (
    <>
      <Header isSignedIn={Boolean(userData.user)} />
      {viewerChapter.photos.length === 0 ? (
        <main className="empty-chapter-shell">
          <section className="empty-chapter">
            <p className="chapter-kicker">A visual chapter</p>
            <h1>{viewerChapter.title}</h1>
            <p>No photos in this chapter yet</p>
          </section>
        </main>
      ) : (
        <ChapterViewer
          chapter={viewerChapter}
          interactionsEnabled
          isOwner={chapterRow.owner_id === userData.user?.id}
          shareToken={shareToken}
        />
      )}
    </>
  );
}

async function toViewerChapter(
  chapter: ChapterRow,
  photos: PhotoRow[],
): Promise<Chapter> {
  const viewerPhotos: Photo[] = await Promise.all(
    photos.map(async (photo) => ({
      id: photo.id,
      src: photo.display_key ? await generateMediaUrl(photo.display_key) : photo.src,
      thumbSrc: photo.thumb_key ? await generateMediaUrl(photo.thumb_key) : undefined,
      downloadUrl: photo.original_key
        ? `/api/photos/${photo.id}/download`
        : photo.src,
      alt: photo.alt,
      aspectRatio: photo.aspect_ratio,
      orientation: photo.orientation,
      caption: photo.caption ?? "",
      exif: {
        camera: photo.camera ?? "Camera unavailable",
        lens: photo.lens ?? "—",
        aperture: photo.aperture ?? "—",
        iso: photo.iso,
      },
    })),
  );

  const reactions: Reaction[] = viewerPhotos.flatMap((photo) => {
    return reactionChoices.map((emoji) => ({
      id: `${photo.id}-${encodeURIComponent(emoji)}`,
      photoId: photo.id,
      emoji,
      count: 0,
      reacted: false,
    }));
  });

  return {
    id: chapter.id,
    title: chapter.title,
    subtitle: chapter.subtitle ?? "A quiet collection of moments.",
    dateRange: chapter.event_date
      ? new Date(`${chapter.event_date}T00:00:00`).toLocaleDateString("en", {
          day: "numeric",
          month: "short",
          year: "numeric",
        }).toUpperCase()
      : "UNDATED CHAPTER",
    location: "",
    photos: viewerPhotos,
    guestNotes: [],
    reactions,
  };
}
