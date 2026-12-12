import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import ChapterViewer from "@/components/ChapterViewer";
import Header from "@/components/Header";
import {
  VIEWER_PHOTO_COLUMNS,
  fetchRowsInChunks,
  getAccessibleChapterScope,
  resolveChapterCover,
} from "@/lib/data/chapters";
import { formatDateRange } from "@/lib/dates";
import { generateMediaUrl } from "@/lib/r2";
import { HEART_REACTION } from "@/lib/reactions";
import { createClient } from "@/lib/supabase/server";
import type { Chapter, Photo, Reaction } from "@/types/chapter";
import type { Database } from "@/types/database";
import { isLinkAccessible } from "@/lib/visibility";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type PhotoRow = Omit<
  Database["public"]["Tables"]["photos"]["Row"],
  "file_size_bytes"
>;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}): Promise<Metadata> {
  const { shareToken } = await params;
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const { chapter, chapterIds } = await getAccessibleChapterScope(
    supabase,
    shareToken,
    userData.user?.id,
  );
  if (!chapter || !isLinkAccessible(chapter.visibility)) {
    return {
      title: "Private Chapter | hiplah",
      description: "This chapter is private.",
      robots: { index: false, follow: false },
    };
  }
  const { data: photos, error: photoError } = await supabase
    .from("photos")
    .select("id")
    .in("chapter_id", chapterIds)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });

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
    title: `${chapter.title} | hiplah`,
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

  const {
    chapter: chapterRow,
    subchapters: subchapterRows,
    chapterIds,
  } = await getAccessibleChapterScope(
    supabase,
    shareToken,
    userData.user?.id,
  );
  if (!chapterRow) notFound();

  const { data: photoRows, error: photoError } =
    await fetchRowsInChunks<PhotoRow>(chapterIds, (chunk, from, to) =>
      supabase
        .from("photos")
        .select(VIEWER_PHOTO_COLUMNS, { count: "exact" })
        .in("chapter_id", chunk)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    );

  if (photoError) throw new Error(`Unable to load photos: ${photoError.message}`);

  const viewerChapter = await toViewerChapter(
    chapterRow,
    (photoRows ?? []).filter((photo) => photo.chapter_id === chapterRow.id),
  );
  viewerChapter.subchapters = await Promise.all(
    subchapterRows.map((subchapter) =>
      toViewerChapter(
        subchapter,
        (photoRows ?? []).filter((photo) => photo.chapter_id === subchapter.id),
      ),
    ),
  );

  if (chapterRow.parent_chapter_id) {
    const { data: parent } = await supabase
      .from("chapters")
      .select("id, title, share_token, visibility, owner_id")
      .eq("id", chapterRow.parent_chapter_id)
      .maybeSingle();
    if (
      parent &&
      (isLinkAccessible(parent.visibility) || parent.owner_id === userData.user?.id)
    ) {
      viewerChapter.parent = {
        id: parent.id,
        title: parent.title,
        shareToken: parent.share_token,
      };
    }
  }
  const totalPhotoCount =
    viewerChapter.photos.length +
    (viewerChapter.subchapters ?? []).reduce(
      (total, subchapter) => total + subchapter.photos.length,
      0,
    );
  const creatorProfile =
    chapterRow.visibility === "profile"
      ? await getChapterCreatorProfile(supabase, chapterRow.owner_id)
      : null;

  return (
    <>
      <Header
        isSignedIn={Boolean(userData.user)}
      />
      {totalPhotoCount === 0 ? (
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
          creatorProfile={creatorProfile}
        />
      )}
    </>
  );
}

async function getChapterCreatorProfile(
  supabase: Awaited<ReturnType<typeof createClient>>,
  ownerId: string,
) {
  const { data: profile, error } = await supabase
    .from("profiles")
    .select("username, display_name, avatar_key")
    .eq("id", ownerId)
    .not("username", "is", null)
    .maybeSingle();
  if (error) {
    throw new Error(`Unable to load chapter creator: ${error.message}`);
  }
  if (!profile?.username) return null;
  return {
    username: profile.username,
    displayName: profile.display_name?.trim() || null,
    avatarUrl: profile.avatar_key
      ? await generateMediaUrl(profile.avatar_key)
      : null,
  };
}

async function toViewerChapter(
  chapter: ChapterRow,
  photos: PhotoRow[],
): Promise<Chapter> {
  const resolvedCover = resolveChapterCover(photos);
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
      isCover: photo.is_cover,
      caption: photo.caption ?? "",
      exif: {
        camera: photo.camera ?? "Camera unavailable",
        lens: photo.lens ?? "Unavailable",
        aperture: photo.aperture ?? "Unavailable",
        iso: photo.iso,
      },
    })),
  );

  const reactions: Reaction[] = viewerPhotos.flatMap((photo) => {
    return [{
      id: `${photo.id}-${encodeURIComponent(HEART_REACTION)}`,
      photoId: photo.id,
      emoji: HEART_REACTION,
      count: 0,
      reacted: false,
    }];
  });

  return {
    id: chapter.id,
    title: chapter.title,
    subtitle: chapter.subtitle ?? "A quiet collection of moments.",
    dateRange: formatDateRange(
      chapter.event_date,
      chapter.end_date,
      "UNDATED CHAPTER",
    ).toUpperCase(),
    location: "",
    country: chapter.country,
    city: chapter.city,
    category: chapter.category,
    eventDate: chapter.event_date,
    endDate: chapter.end_date,
    shareToken: chapter.share_token,
    coverPhotoId: resolvedCover?.id,
    photos: viewerPhotos,
    guestNotes: [],
    reactions,
  };
}
