import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getChapterCountries } from "@/lib/countries";
import { formatDateRange } from "@/lib/dates";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { toAccountQuotaUsage } from "@/lib/quotas";
import { generateMediaUrl } from "@/lib/r2";
import { HEART_REACTION } from "@/lib/reactions";
import { createClient } from "@/lib/supabase/server";
import { isLinkAccessible } from "@/lib/visibility";
import type { Chapter, Photo, Reaction } from "@/types/chapter";
import type { Database } from "@/types/database";
import {
  BUILDER_PHOTO_COLUMNS,
  CHAPTER_COLUMNS,
  VIEWER_PHOTO_COLUMNS,
  fetchRowsInChunks,
  groupBy,
  resolveChapterCover,
} from "@/lib/data/chapters";
import ChapterBuilder, {
  type BuilderPhoto,
  type BuilderSubchapter,
} from "./ChapterBuilder";
import ChapterPresentationWorkspace from "./ChapterPresentationWorkspace";
import type { Plan } from "@/lib/plan-types";
import type { LinkedPlanDaySummary } from "@/lib/planSync";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type BuilderPhotoRow = Omit<BuilderPhoto, "thumbUrl" | "displayUrl" | "videoUrl">;
type ViewerPhotoRow = Pick<
  Database["public"]["Tables"]["photos"]["Row"],
  | "id"
  | "chapter_id"
  | "src"
  | "original_key"
  | "display_key"
  | "thumb_key"
  | "media_type"
  | "video_key"
  | "video_mime_type"
  | "video_duration_seconds"
  | "video_size_bytes"
  | "is_cover"
  | "alt"
  | "aspect_ratio"
  | "orientation"
  | "caption"
  | "camera"
  | "lens"
  | "aperture"
  | "shutter_speed"
  | "iso"
  | "gps_latitude"
  | "gps_longitude"
  | "taken_at"
  | "sort_order"
  | "created_at"
>;

export default function ChapterWorkspacePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string; mode?: string; view?: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Opening chapter...</main>}>
      <ChapterWorkspaceContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function ChapterWorkspaceContent({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ section?: string; mode?: string; view?: string }>;
}) {
  await connection();
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const isEditMode = query.mode === "edit" || Boolean(query.section);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    { data: chapter, error: chapterError },
    { data: profile, error: profileError },
    quotaUsage,
  ] = await Promise.all([
    supabase
      .from("chapters")
      .select(CHAPTER_COLUMNS)
      .eq("id", id)
      .eq("owner_id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("username, display_name, avatar_key, favorite_countries")
      .eq("id", user.id)
      .maybeSingle(),
    getUserQuotaUsage(supabase),
  ]);
  if (chapterError) {
    throw new Error(`Unable to load chapter: ${chapterError.message}`);
  }
  if (!chapter) notFound();
  if (chapter.parent_chapter_id) {
    redirect(
      `/dashboard/chapters/${chapter.parent_chapter_id}?mode=edit&section=${chapter.id}`,
    );
  }

  const [
    { data: subchapters, error: subchapterError },
    { data: linkedTripPlan, error: linkedPlanError },
    { data: standaloneTripPlans, error: standalonePlanError },
    profileAvatarUrl,
  ] = await Promise.all([
    supabase
      .from("chapters")
      .select(CHAPTER_COLUMNS)
      .eq("parent_chapter_id", chapter.id)
      .eq("owner_id", user.id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    supabase
      .from("trip_plans")
      .select(
        "id, owner_id, chapter_id, title, country, start_date, end_date, share_token, show_on_chapter, companion_enabled, pin_version, created_at, updated_at",
      )
      .eq("owner_id", user.id)
      .eq("chapter_id", chapter.id)
      .maybeSingle(),
    isEditMode
      ? supabase
          .from("trip_plans")
          .select(
            "id, owner_id, chapter_id, title, country, start_date, end_date, share_token, show_on_chapter, companion_enabled, pin_version, created_at, updated_at",
          )
          .eq("owner_id", user.id)
          .is("chapter_id", null)
          .order("created_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
    profile?.avatar_key ? generateMediaUrl(profile.avatar_key) : Promise.resolve(null),
  ]);

  const loadError =
    profileError ?? subchapterError ?? linkedPlanError ?? standalonePlanError;
  if (loadError) {
    throw new Error(`Unable to load chapter details: ${loadError.message}`);
  }

  const { data: financeTrackers } = linkedTripPlan
    ? await supabase
        .from("expense_trackers")
        .select("id, title, chapter_id")
        .eq("owner_id", user.id)
        .or(`chapter_id.eq.${chapter.id},plan_id.eq.${linkedTripPlan.id}`)
        .limit(2)
    : await supabase
        .from("expense_trackers")
        .select("id, title, chapter_id")
        .eq("owner_id", user.id)
        .eq("chapter_id", chapter.id)
        .limit(1);
  const linkedFinanceTracker =
    (financeTrackers ?? []).find((t) => t.chapter_id === chapter.id) ??
    financeTrackers?.[0] ??
    null;

  const vaultFilters = [`chapter_id.eq.${chapter.id}`];
  if (linkedTripPlan) vaultFilters.push(`plan_id.eq.${linkedTripPlan.id}`);
  if (linkedFinanceTracker) {
    vaultFilters.push(`finance_tracker_id.eq.${linkedFinanceTracker.id}`);
  }
  const { data: chapterVaults } = await supabase
    .from("trip_vaults")
    .select("id, title, chapter_id")
    .eq("owner_id", user.id)
    .or(vaultFilters.join(","))
    .limit(3);
  const linkedVault =
    (chapterVaults ?? []).find((v) => v.chapter_id === chapter.id) ??
    chapterVaults?.[0] ??
    null;

  const profileDisplayName = profile?.display_name?.trim() || null;
  const profileUsername = profile?.username ?? null;
  const profileQuota = toAccountQuotaUsage(quotaUsage);

  // Default: Owner Presentation View inside Unified Workspace shell
  if (!isEditMode) {
    const chapterIds = [chapter.id, ...(subchapters ?? []).map((s) => s.id)];
    const { data: viewerPhotoRows, error: viewerPhotoError } =
      await fetchRowsInChunks<ViewerPhotoRow>(chapterIds, (chunk, from, to) =>
        supabase
          .from("photos")
          .select(VIEWER_PHOTO_COLUMNS, { count: "exact" })
          .in("chapter_id", chunk)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true })
          .order("id", { ascending: true })
          .range(from, to),
      );
    if (viewerPhotoError) {
      throw new Error(`Unable to load chapter photos: ${viewerPhotoError.message}`);
    }
    const photosByChapter = groupBy(
      viewerPhotoRows,
      (photo) => photo.chapter_id,
    );

    const [viewerMain, viewerSubchapters] = await Promise.all([
      toViewerChapter(
        chapter as ChapterRow,
        photosByChapter.get(chapter.id) ?? [],
      ),
      Promise.all(
        (subchapters ?? []).map((sub) =>
          toViewerChapter(sub as ChapterRow, photosByChapter.get(sub.id) ?? []),
        ),
      ),
    ]);
    const viewerChapter: Chapter = {
      ...viewerMain,
      subchapters: viewerSubchapters,
    };
    const totalPhotoCount =
      viewerChapter.photos.length +
      viewerSubchapters.reduce((sum, sub) => sum + sub.photos.length, 0);

    const creatorProfile = profileUsername
      ? {
          username: profileUsername,
          displayName: profileDisplayName,
          avatarUrl: profileAvatarUrl,
        }
      : null;

    return (
      <ChapterPresentationWorkspace
        chapterId={chapter.id}
        viewerChapter={viewerChapter}
        totalPhotoCount={totalPhotoCount}
        shareToken={chapter.share_token}
        canShareLink={isLinkAccessible(chapter.visibility)}
        links={{
          chapterId: chapter.id,
          planId: linkedTripPlan?.id ?? null,
          vaultId: linkedVault?.id ?? null,
          trackerId: linkedFinanceTracker?.id ?? null,
        }}
        country={chapter.country}
        startDate={chapter.event_date}
        endDate={chapter.end_date}
        category={chapter.category}
        initialViewMode={query.view === "book" ? "book" : "gallery"}
        creatorProfile={creatorProfile}
        profileDisplayName={profileDisplayName}
        profileUsername={profileUsername}
        profileAvatarUrl={profileAvatarUrl}
        profileEmail={user.email ?? null}
        profileQuota={profileQuota}
      />
    );
  }

  // Edit mode (?mode=edit): Chapter Builder
  const [
    { data: photos, error: photoError },
    { data: subchapterPhotoRows, error: subPhotoError },
  ] = await Promise.all([
    supabase
      .from("photos")
      .select(BUILDER_PHOTO_COLUMNS)
      .eq("chapter_id", id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true }),
    fetchRowsInChunks<BuilderPhotoRow>(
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
    ),
  ]);
  if (photoError) {
    throw new Error(`Unable to load chapter photos: ${photoError.message}`);
  }
  if (subPhotoError) {
    throw new Error(`Unable to load subchapter photos: ${subPhotoError.message}`);
  }
  const photosBySubchapter = groupBy(
    subchapterPhotoRows,
    (photo) => photo.chapter_id,
  );

  const [signedPhotos, builderSubchapters] = await Promise.all([
    signBuilderPhotos(photos ?? []),
    Promise.all(
      (subchapters ?? []).map(async (subchapter): Promise<BuilderSubchapter> => {
        const subchapterPhotos = photosBySubchapter.get(subchapter.id) ?? [];
        const cover = resolveChapterCover(subchapterPhotos);
        const [signedSubPhotos, coverUrl] = await Promise.all([
          signBuilderPhotos(subchapterPhotos),
          cover?.thumb_key
            ? generateMediaUrl(cover.thumb_key)
            : Promise.resolve(cover?.src ?? null),
        ]);
        return {
          ...subchapter,
          photoCount: subchapterPhotos.length,
          photos: signedSubPhotos,
          coverUrl,
        };
      }),
    ),
  ]);

  let linkedPlanDays: LinkedPlanDaySummary[] = [];
  if (linkedTripPlan) {
    const { data: dayRows, error } = await supabase
      .from("trip_plan_days")
      .select("id, day_number, title, plan_date, linked_subchapter_id, sort_order")
      .eq("plan_id", linkedTripPlan.id)
      .order("sort_order", { ascending: true })
      .order("day_number", { ascending: true });
    if (error) {
      throw new Error(`Unable to load trip plan days: ${error.message}`);
    }
    linkedPlanDays = dayRows ?? [];
  }

  return (
    <ChapterBuilder
      chapter={chapter as ChapterRow}
      photos={signedPhotos}
      parent={null}
      subchapters={builderSubchapters}
      profileUsername={profileUsername}
      profileDisplayName={profileDisplayName}
      profileAvatarUrl={profileAvatarUrl}
      profileEmail={user.email ?? null}
      profileQuota={profileQuota}
      initialFavoriteCountries={profile?.favorite_countries ?? []}
      initialSection={query.section}
      initialLinkedTripPlan={
        linkedTripPlan
          ? ({
              ...linkedTripPlan,
              day_count: linkedPlanDays.length,
              linked_chapter: null,
            } satisfies Plan)
          : null
      }
      initialLinkedPlanDays={linkedPlanDays}
      initialLinkedFinanceTracker={
        linkedFinanceTracker
          ? { id: linkedFinanceTracker.id, title: linkedFinanceTracker.title }
          : null
      }
      initialLinkedVault={
        linkedVault ? { id: linkedVault.id, title: linkedVault.title } : null
      }
      standaloneTripPlans={(standaloneTripPlans ?? []).map(
        (plan) =>
          ({
            ...plan,
            linked_chapter: null,
          }) satisfies Plan,
      )}
    />
  );
}

function signBuilderPhotos(photos: BuilderPhotoRow[]): Promise<BuilderPhoto[]> {
  return Promise.all(
    photos.map(async (photo) => {
      const [thumbSigned, displaySigned, videoSigned] = await Promise.all([
        photo.thumb_key ? generateMediaUrl(photo.thumb_key) : Promise.resolve(""),
        photo.display_key
          ? generateMediaUrl(photo.display_key)
          : Promise.resolve(""),
        photo.media_type === "video" && photo.video_key
          ? generateMediaUrl(photo.video_key)
          : Promise.resolve(undefined),
      ]);
      return {
        ...photo,
        thumbUrl: thumbSigned || displaySigned || photo.src,
        displayUrl: displaySigned || thumbSigned || photo.src,
        videoUrl: videoSigned,
      };
    }),
  );
}

async function toViewerChapter(
  chapter: ChapterRow,
  photos: ViewerPhotoRow[],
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
          photo.media_type === "video"
            ? photo.video_key || photo.original_key
              ? `/api/photos/${photo.id}/download`
              : undefined
            : photo.original_key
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

  const reactions: Reaction[] = viewerPhotos.map((photo) => ({
    id: `${photo.id}-${encodeURIComponent(HEART_REACTION)}`,
    photoId: photo.id,
    emoji: HEART_REACTION,
    count: 0,
    reacted: false,
  }));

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
