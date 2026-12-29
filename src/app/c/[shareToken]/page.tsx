import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { cache, Suspense } from "react";
import ChapterViewer from "@/components/ChapterViewer";
import Header from "@/components/Header";
import {
  VIEWER_PHOTO_COLUMNS,
  fetchRowsInChunks,
  getAccessibleChapterScope,
  resolveChapterCover,
} from "@/lib/data/chapters";
import { formatCountriesDisplay, getChapterCountries } from "@/lib/countries";
import { formatDateRange } from "@/lib/dates";
import { generateMediaUrl } from "@/lib/r2";
import { HEART_REACTION } from "@/lib/reactions";
import { createClient, getCachedUser } from "@/lib/supabase/server";
import type { Chapter, Photo, Reaction } from "@/types/chapter";
import type { PublicItinerary } from "@/lib/plan-types";
import type { Database } from "@/types/database";
import { isLinkAccessible } from "@/lib/visibility";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type PhotoRow = Omit<
  Database["public"]["Tables"]["photos"]["Row"],
  "file_size_bytes" | "file_hash" | "original_filename"
>;

const getCachedChapterScope = cache(async (shareToken: string) => {
  const supabase = await createClient();
  const user = await getCachedUser();
  return getAccessibleChapterScope(supabase, shareToken, user?.id);
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}): Promise<Metadata> {
  const { shareToken } = await params;
  const supabase = await createClient();
  const { chapter, chapterIds } = await getCachedChapterScope(shareToken);
  if (!chapter || !isLinkAccessible(chapter.visibility)) {
    return {
      title: "Private Chapter",
      description: "This chapter is private.",
      robots: { index: false, follow: false },
    };
  }
  const { data: photos, error: photoError } = await supabase
    .from("photos")
    .select("id")
    .in("chapter_id", chapterIds)
    .limit(1);

  if (photoError) {
    throw new Error(`Unable to load chapter preview: ${photoError.message}`);
  }

  const countriesDisplay = formatCountriesDisplay(
    getChapterCountries(chapter),
    { maxVisible: 3, separator: " · " },
  );
  const description =
    chapter.subtitle?.trim().slice(0, 160) ||
    (countriesDisplay
      ? `${countriesDisplay} - View this HD photo chapter on hiplah.`
      : "View this HD photo chapter on hiplah.");
  const ogTitle = countriesDisplay
    ? `${chapter.title} · ${countriesDisplay}`
    : chapter.title;
  const imageUrl = photos && photos.length > 0
    ? `/c/${shareToken}/og-image`
    : undefined;

  return {
    title: chapter.title,
    description,
    robots: { index: false, follow: false },
    openGraph: {
      title: ogTitle,
      description,
      type: "website",
      url: `/c/${shareToken}`,
      siteName: "hiplah",
      images: imageUrl
        ? [{ url: imageUrl, width: 1200, height: 630, alt: ogTitle }]
        : undefined,
    },
    twitter: {
      card: "summary_large_image",
      title: ogTitle,
      description,
      images: imageUrl ? [imageUrl] : undefined,
    },
  };
}

export default function SharedChapterPage({
  params,
  searchParams,
}: {
  params: Promise<{ shareToken: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening chapter...</main>}>
      <SharedChapterContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function SharedChapterContent({
  params,
  searchParams,
}: {
  params: Promise<{ shareToken: string }>;
  searchParams: Promise<{ view?: string }>;
}) {
  await connection();

  const [{ shareToken }, resolvedSearch] = await Promise.all([
    params,
    searchParams,
  ]);
  const initialViewMode = resolvedSearch.view === "book" ? "book" : "gallery";
  const supabase = await createClient();
  const user = await getCachedUser();

  const {
    chapter: chapterRow,
    subchapters: subchapterRows,
    chapterIds,
  } = await getCachedChapterScope(shareToken);
  if (!chapterRow) notFound();

  const [
    { data: photoRows, error: photoError },
    parentLookup,
    creatorProfilePromise,
  ] = await Promise.all([
    fetchRowsInChunks<PhotoRow>(chapterIds, (chunk, from, to) =>
      supabase
        .from("photos")
        .select(VIEWER_PHOTO_COLUMNS, { count: "exact" })
        .in("chapter_id", chunk)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
    ),
    chapterRow.parent_chapter_id
      ? supabase
          .from("chapters")
          .select(
            "id, title, share_token, visibility, owner_id, allow_downloads",
          )
          .eq("id", chapterRow.parent_chapter_id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    chapterRow.visibility === "profile"
      ? getChapterCreatorProfile(supabase, chapterRow.owner_id)
      : Promise.resolve(null),
  ]);

  if (photoError) throw new Error(`Unable to load photos: ${photoError.message}`);
  if (parentLookup.error) {
    throw new Error(`Unable to load parent chapter: ${parentLookup.error.message}`);
  }

  const parentRow = parentLookup.data;
  const effectiveAllowDownloads = chapterRow.parent_chapter_id
    ? (parentRow?.allow_downloads ?? false)
    : Boolean(chapterRow.allow_downloads);
  const topLevelChapterId = chapterRow.parent_chapter_id ?? chapterRow.id;
  const isOwner =
    (parentRow?.owner_id ?? chapterRow.owner_id) === user?.id;
  const canDownload = isOwner || effectiveAllowDownloads;
  let ownerPlanHref: string | undefined;
  let publicItinerary: PublicItinerary | null = null;

  const [itineraryResult, viewerMain, viewerSubchapters] = await Promise.all([
    isOwner
      ? supabase
          .from("trip_plans")
          .select("id")
          .eq("chapter_id", topLevelChapterId)
          .eq("owner_id", user?.id ?? "")
          .maybeSingle()
          .then(({ data, error }) => {
            if (error) {
              throw new Error(`Unable to load linked plan: ${error.message}`);
            }
            return { kind: "owner" as const, ownerPlanId: data?.id ?? null };
          })
      : supabase
          .rpc("get_public_chapter_trip_plan", {
            p_chapter_id: topLevelChapterId,
          })
          .then(({ data, error }) => {
            if (error) {
              throw new Error(`Unable to load itinerary: ${error.message}`);
            }
            return {
              kind: "public" as const,
              itinerary: data as unknown as PublicItinerary | null,
            };
          }),
    toViewerChapter(
      chapterRow,
      (photoRows ?? []).filter((photo) => photo.chapter_id === chapterRow.id),
      canDownload,
    ),
    Promise.all(
      subchapterRows.map((subchapter) =>
        toViewerChapter(
          subchapter,
          (photoRows ?? []).filter((photo) => photo.chapter_id === subchapter.id),
          canDownload,
        ),
      ),
    ),
  ]);

  if (itineraryResult.kind === "owner") {
    if (itineraryResult.ownerPlanId) {
      ownerPlanHref = `/dashboard/plans/${itineraryResult.ownerPlanId}`;
    }
  } else {
    publicItinerary = itineraryResult.itinerary;
  }

  if (publicItinerary?.days.length) {
    const visibleSubchapterIds = new Set(
      (subchapterRows ?? []).map((subchapter) => subchapter.id),
    );
    if (chapterRow.parent_chapter_id) {
      const { data: visibleSiblings, error: siblingError } = await supabase
        .from("chapters")
        .select("id, visibility, owner_id")
        .eq("parent_chapter_id", topLevelChapterId);
      if (siblingError) {
        throw new Error(`Unable to load itinerary chapters: ${siblingError.message}`);
      }
      for (const sibling of visibleSiblings ?? []) {
        if (
          isLinkAccessible(sibling.visibility) ||
          sibling.owner_id === user?.id
        ) {
          visibleSubchapterIds.add(sibling.id);
        }
      }
    }
    publicItinerary = {
      ...publicItinerary,
      days: publicItinerary.days.map((day) => ({
        ...day,
        linked_subchapter_id:
          day.linked_subchapter_id &&
          visibleSubchapterIds.has(day.linked_subchapter_id)
            ? day.linked_subchapter_id
            : null,
      })),
    };
  }

  const viewerChapter: Chapter = {
    ...viewerMain,
    subchapters: viewerSubchapters,
  };

  if (
    parentRow &&
    (isLinkAccessible(parentRow.visibility) || parentRow.owner_id === user?.id)
  ) {
    viewerChapter.parent = {
      id: parentRow.id,
      title: parentRow.title,
      shareToken: parentRow.share_token,
    };
  }
  const totalPhotoCount =
    viewerChapter.photos.length +
    (viewerChapter.subchapters ?? []).reduce(
      (total, subchapter) => total + subchapter.photos.length,
      0,
    );
  const creatorProfile = creatorProfilePromise;

  const canShareLink = isLinkAccessible(chapterRow.visibility);

  return (
    <>
      <Header isSignedIn={Boolean(user)} />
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
          isOwner={isOwner}
          canDownload={canDownload}
          canShareLink={canShareLink}
          shareToken={shareToken}
          creatorProfile={creatorProfile}
          publicItinerary={publicItinerary}
          initialViewMode={initialViewMode}
          {...(ownerPlanHref ? { ownerPlanHref } : {})}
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
  canDownload: boolean,
): Promise<Chapter> {
  const resolvedCover = resolveChapterCover(photos);
  const viewerPhotos: Photo[] = await Promise.all(
    photos.map(async (photo) => {
      const [src, thumbSrc, videoSrc] = await Promise.all([
        photo.display_key
          ? generateMediaUrl(photo.display_key)
          : Promise.resolve(photo.src),
        photo.thumb_key
          ? generateMediaUrl(photo.thumb_key)
          : Promise.resolve(undefined),
        photo.media_type === "video" && photo.video_key
          ? generateMediaUrl(photo.video_key)
          : Promise.resolve(undefined),
      ]);
      return {
        id: photo.id,
        src,
        thumbSrc,
        downloadUrl:
          canDownload &&
          (photo.media_type === "video"
            ? Boolean(photo.video_key ?? photo.original_key)
            : Boolean(photo.original_key))
            ? `/api/photos/${photo.id}/download`
            : undefined,
        mediaType: photo.media_type ?? "photo",
        videoSrc,
        videoMimeType: photo.video_mime_type ?? null,
        videoDurationSeconds: photo.video_duration_seconds ?? null,
        alt: photo.alt,
        aspectRatio: photo.aspect_ratio,
        orientation: photo.orientation,
        isCover: photo.is_cover,
        caption: photo.caption ?? "",
        exif: {
          camera: photo.camera ?? "Camera unavailable",
          lens: photo.lens ?? "Unavailable",
          aperture: photo.aperture ?? "Unavailable",
          shutterSpeed: photo.shutter_speed ?? null,
          iso: photo.iso,
          gpsLatitude: photo.gps_latitude ?? null,
          gpsLongitude: photo.gps_longitude ?? null,
        },
      };
    }),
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
    countries: getChapterCountries(chapter),
    city: chapter.city,
    category: chapter.category,
    tag: chapter.tag,
    eventDate: chapter.event_date,
    endDate: chapter.end_date,
    shareToken: chapter.share_token,
    coverPhotoId: resolvedCover?.id,
    photos: viewerPhotos,
    guestNotes: [],
    reactions,
  };
}
