import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { toAccountQuotaUsage } from "@/lib/quotas";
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
import type { Plan } from "@/lib/plan-types";
import type { LinkedPlanDaySummary } from "@/lib/planSync";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];
type BuilderPhotoRow = Omit<BuilderPhoto, "thumbUrl" | "displayUrl">;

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
  const [{ data: profile, error: profileError }, quotaUsage] = await Promise.all([
    supabase
      .from("profiles")
      .select("username, display_name, avatar_key, favorite_countries")
      .eq("id", user.id)
      .maybeSingle(),
    getUserQuotaUsage(supabase),
  ]);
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
  const [
    { data: linkedTripPlan, error: linkedPlanError },
    { data: standaloneTripPlans, error: standalonePlanError },
  ] = await Promise.all([
    supabase
      .from("trip_plans")
      .select(
        "id, owner_id, chapter_id, title, country, start_date, end_date, share_token, show_on_chapter, companion_enabled, pin_version, created_at, updated_at",
      )
      .eq("owner_id", user.id)
      .eq("chapter_id", chapter.id)
      .maybeSingle(),
    supabase
      .from("trip_plans")
      .select(
        "id, owner_id, chapter_id, title, country, start_date, end_date, share_token, show_on_chapter, companion_enabled, pin_version, created_at, updated_at",
      )
      .eq("owner_id", user.id)
      .is("chapter_id", null)
      .order("created_at", { ascending: false }),
  ]);
  if (linkedPlanError) {
    throw new Error(`Unable to load linked trip plan: ${linkedPlanError.message}`);
  }
  if (standalonePlanError) {
    throw new Error(`Unable to load standalone trip plans: ${standalonePlanError.message}`);
  }
  let linkedPlanDays: LinkedPlanDaySummary[] = [];
  if (linkedTripPlan) {
    const { data: dayRows, error } = await supabase
      .from("trip_plan_days")
      .select("id, day_number, title, plan_date, linked_subchapter_id, sort_order")
      .eq("plan_id", linkedTripPlan.id)
      .order("sort_order", { ascending: true })
      .order("day_number", { ascending: true });
    if (error) throw new Error(`Unable to load trip plan days: ${error.message}`);
    linkedPlanDays = dayRows ?? [];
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

  return (
    <ChapterBuilder
      chapter={chapter as ChapterRow}
      photos={signedPhotos}
      parent={null}
      subchapters={builderSubchapters}
      profileUsername={profile?.username ?? null}
      profileDisplayName={profile?.display_name?.trim() || null}
      profileAvatarUrl={
        profile?.avatar_key ? await generateMediaUrl(profile.avatar_key) : null
      }
      profileEmail={user.email ?? null}
      profileQuota={toAccountQuotaUsage(quotaUsage)}
      initialFavoriteCountries={profile?.favorite_countries ?? []}
      initialSection={(await searchParams).section}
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
      standaloneTripPlans={(
        standaloneTripPlans ?? []
      ).map((plan) => ({
        ...plan,
        linked_chapter: null,
      } satisfies Plan))}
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
      displayUrl:
        (photo.display_key && (await generateMediaUrl(photo.display_key))) ||
        (photo.thumb_key && (await generateMediaUrl(photo.thumb_key))) ||
        photo.src,
    })),
  );
}
