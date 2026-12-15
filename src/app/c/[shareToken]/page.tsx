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
import { createClient, getCachedUser } from "@/lib/supabase/server";
import type { Chapter, Photo, Reaction } from "@/types/chapter";
import type { PublicItinerary } from "@/lib/plan-types";
import { DAY_SELECT, STOP_SELECT } from "@/lib/plans";
import type { Database } from "@/types/database";
import { isLinkAccessible } from "@/lib/visibility";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type PhotoRow = Omit<
  Database["public"]["Tables"]["photos"]["Row"],
  "file_size_bytes" | "file_hash" | "original_filename"
>;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ shareToken: string }>;
}): Promise<Metadata> {
  const { shareToken } = await params;
  const supabase = await createClient();
  const user = await getCachedUser();
  const { chapter, chapterIds } = await getAccessibleChapterScope(
    supabase,
    shareToken,
    user?.id,
  );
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
    title: chapter.title,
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
  const user = await getCachedUser();

  const {
    chapter: chapterRow,
    subchapters: subchapterRows,
    chapterIds,
  } = await getAccessibleChapterScope(
    supabase,
    shareToken,
    user?.id,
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

  let effectiveAllowDownloads = Boolean(chapterRow.allow_downloads);
  let topLevelChapterId = chapterRow.id;
  let parentRow: Pick<
    ChapterRow,
    "id" | "title" | "share_token" | "visibility" | "owner_id" | "allow_downloads"
  > | null = null;
  if (chapterRow.parent_chapter_id) {
    topLevelChapterId = chapterRow.parent_chapter_id;
    const { data: parent, error: parentError } = await supabase
      .from("chapters")
      .select(
        "id, title, share_token, visibility, owner_id, allow_downloads",
      )
      .eq("id", chapterRow.parent_chapter_id)
      .maybeSingle();
    if (parentError) {
      throw new Error(`Unable to load parent chapter: ${parentError.message}`);
    }
    parentRow = parent;
    effectiveAllowDownloads = parent?.allow_downloads ?? false;
  }
  const isOwner =
    (parentRow?.owner_id ?? chapterRow.owner_id) === user?.id;
  const canDownload = isOwner || effectiveAllowDownloads;
  let ownerPlanHref: string | undefined;
  let isItineraryPrivate = false;
  let publicItinerary: PublicItinerary | null = null;
  if (isOwner) {
    const { data: ownerPlan, error: ownerPlanError } = await supabase
      .from("trip_plans")
      .select(
        "id, title, country, start_date, end_date, show_on_chapter, chapter_id",
      )
      .eq("chapter_id", topLevelChapterId)
      .eq("owner_id", user?.id ?? "")
      .maybeSingle();
    if (ownerPlanError) {
      throw new Error(`Unable to load linked plan: ${ownerPlanError.message}`);
    }
    if (ownerPlan) {
      const [{ data: days, error: daysError }, { data: stops, error: stopsError }] =
        await Promise.all([
          supabase
            .from("trip_plan_days")
            .select(DAY_SELECT)
            .eq("plan_id", ownerPlan.id)
            .order("sort_order", { ascending: true }),
          supabase
            .from("trip_plan_stops")
            .select(STOP_SELECT)
            .eq("plan_id", ownerPlan.id)
            .order("sort_order", { ascending: true }),
        ]);
      if (daysError || stopsError) {
        throw new Error(
          `Unable to load linked plan: ${
            daysError?.message ?? stopsError?.message
          }`,
        );
      }
      publicItinerary = {
        title: ownerPlan.title,
        country: ownerPlan.country,
        start_date: ownerPlan.start_date,
        end_date: ownerPlan.end_date,
        days: (days ?? []).map((day) => ({
          id: day.id,
          day_number: day.day_number,
          plan_date: day.plan_date,
          title: day.title,
          summary: day.summary,
          night_area: day.night_area,
          stay_name: day.stay_name,
          stay_map_url: day.stay_map_url,
          transports: day.transports,
          linked_subchapter_id: day.linked_subchapter_id,
          stops: (stops ?? [])
            .filter((stop) => stop.day_id === day.id)
            .map((stop) => ({
              id: stop.id,
              start_time: stop.start_time,
              title: stop.title,
              address: stop.address,
              map_url: stop.map_url,
              drive_duration: stop.drive_duration,
              notes: stop.notes,
              backup_option: stop.backup_option,
              added_by: stop.added_by,
              sort_order: stop.sort_order,
            })),
        })),
      };
      ownerPlanHref = `/dashboard/plans/${ownerPlan.id}`;
      isItineraryPrivate = !ownerPlan.show_on_chapter;
    }
  } else {
    const { data: itineraryData, error: itineraryError } = await supabase.rpc(
      "get_public_chapter_trip_plan",
      { p_chapter_id: topLevelChapterId },
    );
    if (itineraryError) {
      throw new Error(`Unable to load itinerary: ${itineraryError.message}`);
    }
    publicItinerary = itineraryData as unknown as PublicItinerary | null;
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

  const viewerChapter = await toViewerChapter(
    chapterRow,
    (photoRows ?? []).filter((photo) => photo.chapter_id === chapterRow.id),
    canDownload,
  );
  viewerChapter.subchapters = await Promise.all(
    subchapterRows.map((subchapter) =>
      toViewerChapter(
        subchapter,
        (photoRows ?? []).filter((photo) => photo.chapter_id === subchapter.id),
        canDownload,
      ),
    ),
  );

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
  const creatorProfile =
    chapterRow.visibility === "profile"
      ? await getChapterCreatorProfile(supabase, chapterRow.owner_id)
      : null;

  return (
    <>
      <Header
        isSignedIn={Boolean(user)}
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
          isOwner={isOwner}
          canDownload={canDownload}
          shareToken={shareToken}
          creatorProfile={creatorProfile}
          publicItinerary={publicItinerary}
          {...(ownerPlanHref
            ? { ownerPlanHref, isItineraryPrivate }
            : {})}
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
    photos.map(async (photo) => ({
      id: photo.id,
      src: photo.display_key ? await generateMediaUrl(photo.display_key) : photo.src,
      thumbSrc: photo.thumb_key ? await generateMediaUrl(photo.thumb_key) : undefined,
      downloadUrl: canDownload && photo.original_key
        ? `/api/photos/${photo.id}/download`
        : undefined,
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
