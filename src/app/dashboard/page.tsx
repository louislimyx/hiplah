import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  MAX_CHAPTERS_PER_USER,
  MAX_STORAGE_BYTES_PER_USER,
  formatBytes,
} from "@/lib/quotas";
import { resolveChapterCover } from "@/lib/data/chapters";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { generateMediaUrl } from "@/lib/r2";
import { createClient } from "@/lib/supabase/server";
import DashboardClient, { type DashboardChapter } from "./DashboardClient";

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

  const [{ data: chapters, error }, { data: profile, error: profileError }] =
    await Promise.all([
      supabase
        .from("chapters")
        .select("*")
        .eq("owner_id", user.id)
        .is("parent_chapter_id", null)
        .order("created_at", { ascending: false }),
      supabase
        .from("profiles")
        .select("display_name, username, avatar_key")
        .eq("id", user.id)
        .maybeSingle(),
    ]);

  if (error) throw new Error(`Unable to load chapters: ${error.message}`);
  if (profileError) {
    throw new Error(`Unable to load profile: ${profileError.message}`);
  }

  const quotaUsage = await getUserQuotaUsage(supabase);
  const usageLabel = `${quotaUsage.topLevelChapterCount} / ${MAX_CHAPTERS_PER_USER} chapters · ${formatBytes(quotaUsage.totalStorageBytes)} / ${formatBytes(MAX_STORAGE_BYTES_PER_USER)} storage`;

  const dashboardChapters: DashboardChapter[] = await Promise.all(
    (chapters ?? []).map(async (chapter) => {
      const { data: subchapters, error: subchapterError } = await supabase
        .from("chapters")
        .select("id, sort_order, created_at")
        .eq("parent_chapter_id", chapter.id)
        .eq("owner_id", user.id)
        .order("sort_order", { ascending: true })
        .order("created_at", { ascending: true });
      if (subchapterError) {
        throw new Error(`Unable to load subchapters: ${subchapterError.message}`);
      }
      const chapterIds = [
        chapter.id,
        ...(subchapters ?? []).map((item) => item.id),
      ];
      const [
        { count, error: countError },
        { data: coverPhotos, error: coverError },
      ] = await Promise.all([
        supabase
          .from("photos")
          .select("id", { count: "exact", head: true })
          .in("chapter_id", chapterIds),
        supabase
          .from("photos")
          .select("id, chapter_id, thumb_key, src, is_cover, sort_order, created_at")
          .in("chapter_id", chapterIds)
          .order("sort_order", { ascending: true })
          .order("created_at", { ascending: true }),
      ]);
      if (countError) throw new Error(`Unable to count chapter photos: ${countError.message}`);
      if (coverError) throw new Error(`Unable to load chapter cover: ${coverError.message}`);

      const photos = coverPhotos ?? [];
      const coverPhoto = resolveChapterCover(
        photos.filter((photo) => photo.chapter_id === chapter.id),
        (subchapters ?? []).map((subchapter) => ({
          ...subchapter,
          photos: photos.filter((photo) => photo.chapter_id === subchapter.id),
        })),
      );
      const coverUrl = coverPhoto?.thumb_key
        ? await generateMediaUrl(coverPhoto.thumb_key)
        : coverPhoto?.src ?? null;

      return {
        ...chapter,
        photoCount: count ?? 0,
        subchapterCount: subchapters?.length ?? 0,
        coverUrl,
      } satisfies DashboardChapter;
    }),
  );

  return (
    <DashboardClient
      chapters={dashboardChapters}
      usageLabel={usageLabel}
      displayName={profile?.display_name?.trim() || null}
      username={profile?.username ?? null}
      avatarUrl={
        profile?.avatar_key ? await generateMediaUrl(profile.avatar_key) : null
      }
      email={user.email ?? null}
    />
  );
}
