import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  MAX_CHAPTERS_PER_USER,
  MAX_STORAGE_BYTES_PER_USER,
  formatBytes,
} from "@/lib/quotas";
import {
  CHAPTER_COLUMNS,
  fetchRowsInChunks,
  groupBy,
  resolveChapterCover,
} from "@/lib/data/chapters";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { generateMediaUrl, resolveChapterCoverUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import DashboardClient, { type DashboardChapter } from "./DashboardClient";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];

export default function DashboardPage() {
  return (
    <Suspense fallback={<main className="route-loading">Loading your chapters...</main>}>
      <DashboardContent />
    </Suspense>
  );
}

async function DashboardContent() {
  await connection();

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    { data: chapters, error },
    { data: profile, error: profileError },
    { data: standalonePlans, error: plansError },
  ] = await Promise.all([
    supabase
      .from("chapters")
      .select(CHAPTER_COLUMNS)
      .eq("owner_id", user.id)
      .is("parent_chapter_id", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("display_name, username, avatar_key, favorite_countries")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("trip_plans")
      .select("id, title, country, start_date, end_date")
      .eq("owner_id", user.id)
      .is("chapter_id", null)
      .order("start_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
  ]);

  if (error) throw new Error(`Unable to load chapters: ${error.message}`);
  if (profileError) {
    throw new Error(`Unable to load profile: ${profileError.message}`);
  }
  if (plansError) {
    throw new Error(`Unable to load standalone plans: ${plansError.message}`);
  }

  const quotaUsage = await getUserQuotaUsage(supabase);
  const usageLabel = `${quotaUsage.topLevelChapterCount} / ${MAX_CHAPTERS_PER_USER} chapters · ${formatBytes(quotaUsage.totalStorageBytes)} / ${formatBytes(MAX_STORAGE_BYTES_PER_USER)} storage`;

  const dashboardChapters = await loadDashboardChapters(
    supabase,
    user.id,
    chapters ?? [],
  );

  return (
    <DashboardClient
      chapters={dashboardChapters}
      initialStorageBytes={quotaUsage.totalStorageBytes}
      usageLabel={usageLabel}
      displayName={profile?.display_name?.trim() || null}
      username={profile?.username ?? null}
      avatarUrl={
        profile?.avatar_key ? await generateMediaUrl(profile.avatar_key) : null
      }
      email={user.email ?? null}
      favoriteCountries={profile?.favorite_countries ?? []}
      standalonePlans={standalonePlans ?? []}
    />
  );
}

async function loadDashboardChapters(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  chapters: ChapterRow[],
): Promise<DashboardChapter[]> {
  if (chapters.length === 0) return [];

  const { data: subchapterRows, error: subchapterError } = await supabase
    .from("chapters")
    .select("id, parent_chapter_id, sort_order, created_at")
    .in(
      "parent_chapter_id",
      chapters.map((chapter) => chapter.id),
    )
    .eq("owner_id", userId)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (subchapterError) {
    throw new Error(`Unable to load subchapters: ${subchapterError.message}`);
  }
  const subchaptersByParent = groupBy(
    subchapterRows ?? [],
    (subchapter) => subchapter.parent_chapter_id ?? "",
  );

  const { data: photoRows, error: photoError } = await fetchRowsInChunks(
    [
      ...chapters.map((chapter) => chapter.id),
      ...(subchapterRows ?? []).map((subchapter) => subchapter.id),
    ],
    (chunk, from, to) =>
      supabase
        .from("photos")
        .select("id, chapter_id, thumb_key, display_key, src, is_cover, sort_order, created_at", {
          count: "exact",
        })
        .in("chapter_id", chunk)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, to),
  );
  if (photoError) {
    throw new Error(`Unable to load chapter photos: ${photoError.message}`);
  }
  const photosByChapter = groupBy(photoRows, (photo) => photo.chapter_id);

  return Promise.all(
    chapters.map(async (chapter) => {
      const subchapters = (subchaptersByParent.get(chapter.id) ?? []).map(
        (subchapter) => ({
          ...subchapter,
          photos: photosByChapter.get(subchapter.id) ?? [],
        }),
      );
      const directPhotos = photosByChapter.get(chapter.id) ?? [];
      const photoCount =
        directPhotos.length +
        subchapters.reduce((total, subchapter) => total + subchapter.photos.length, 0);

      const coverPhoto = resolveChapterCover(directPhotos, subchapters);
      const coverUrl = coverPhoto
        ? await resolveChapterCoverUrl(coverPhoto)
        : null;

      return {
        ...chapter,
        photoCount,
        subchapterCount: subchapters.length,
        coverUrl,
      } satisfies DashboardChapter;
    }),
  );
}
