import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  CHAPTER_COLUMNS,
  fetchRowsInChunks,
  groupBy,
  resolveChapterCover,
} from "@/lib/data/chapters";
import {
  getChapterCountries,
  getPrimaryRegionForCountries,
  normalizeCountries,
  serializeCountriesLegacy,
} from "@/lib/countries";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { generateMediaUrl, resolveChapterCoverUrl } from "@/lib/r2";
import { getRegionForCountry } from "@/lib/taxonomy";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";
import DashboardClient, {
  type ModuleFilterValue,
  type UnifiedHomeItem,
} from "./DashboardClient";

type ChapterRow = Database["public"]["Tables"]["chapters"]["Row"];

function normalizeModuleParam(raw?: string): ModuleFilterValue {
  if (raw === "journal" || raw === "chapter") return "chapter";
  if (raw === "plan" || raw === "vault" || raw === "finance") {
    return raw;
  }
  return "";
}

export default function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ module?: string }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Loading your home...</main>}>
      <DashboardContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DashboardContent({
  searchParams,
}: {
  searchParams: Promise<{ module?: string }>;
}) {
  await connection();
  const query = await searchParams;
  const initialModuleFilter = normalizeModuleParam(query.module);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    { data: chapters, error: chaptersError },
    { data: plans, error: plansError },
    { data: trackers, error: trackersError },
    { data: vaults, error: vaultsError },
    { data: profile, error: profileError },
    quotaUsage,
  ] = await Promise.all([
    supabase
      .from("chapters")
      .select(CHAPTER_COLUMNS)
      .eq("owner_id", user.id)
      .is("parent_chapter_id", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("trip_plans")
      .select("id, title, country, start_date, end_date, chapter_id, created_at, updated_at")
      .eq("owner_id", user.id)
      .order("start_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false }),
    supabase
      .from("expense_trackers")
      .select("id, title, base_currency, chapter_id, plan_id, created_at, updated_at")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("trip_vaults")
      .select("id, title, country, start_date, end_date, chapter_id, plan_id, finance_tracker_id, created_at, updated_at")
      .eq("owner_id", user.id)
      .order("start_date", { ascending: false, nullsFirst: false })
      .order("updated_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("display_name, username, avatar_key, favorite_countries, preferred_currency")
      .eq("id", user.id)
      .maybeSingle(),
    getUserQuotaUsage(supabase),
  ]);

  const loadError =
    chaptersError ?? plansError ?? trackersError ?? vaultsError ?? profileError;
  if (loadError) {
    throw new Error(`Unable to load home workspace: ${loadError.message}`);
  }

  const chapterRows = chapters ?? [];
  const planRows = plans ?? [];
  const trackerRows = trackers ?? [];
  const vaultRows = vaults ?? [];

  const [
    chapterMetaById,
    { data: planDayRows },
    { data: vaultBookingRows },
  ] = await Promise.all([
    loadChapterMediaMeta(supabase, user.id, chapterRows),
    planRows.length > 0
      ? supabase
          .from("trip_plan_days")
          .select("plan_id")
          .in("plan_id", planRows.map((p) => p.id))
      : Promise.resolve({ data: [] as Array<{ plan_id: string }> }),
    vaultRows.length > 0
      ? supabase
          .from("vault_bookings")
          .select("vault_id, needs_review")
          .in("vault_id", vaultRows.map((v) => v.id))
      : Promise.resolve({
          data: [] as Array<{ vault_id: string; needs_review: boolean }>,
        }),
  ]);

  const dayCountByPlan = new Map<string, number>();
  for (const row of planDayRows ?? []) {
    dayCountByPlan.set(row.plan_id, (dayCountByPlan.get(row.plan_id) ?? 0) + 1);
  }
  const bookingCountByVault = new Map<string, number>();
  const needsReviewByVault = new Map<string, number>();
  for (const row of vaultBookingRows ?? []) {
    bookingCountByVault.set(
      row.vault_id,
      (bookingCountByVault.get(row.vault_id) ?? 0) + 1,
    );
    if (row.needs_review) {
      needsReviewByVault.set(
        row.vault_id,
        (needsReviewByVault.get(row.vault_id) ?? 0) + 1,
      );
    }
  }

  // Union-Find grouping across chapters, plans, vaults, and finance trackers
  // Ensures linked records collapse into 1 unified card and unlinked tools stay visible.
  const parent = new Map<string, string>();
  const ensureKey = (key: string) => {
    if (!parent.has(key)) parent.set(key, key);
  };
  const find = (key: string): string => {
    const p = parent.get(key);
    if (!p || p === key) return key;
    const root = find(p);
    parent.set(key, root);
    return root;
  };
  const union = (a: string, b: string) => {
    ensureKey(a);
    ensureKey(b);
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const c of chapterRows) {
    ensureKey(`chapter:${c.id}`);
  }
  for (const p of planRows) {
    const pKey = `plan:${p.id}`;
    ensureKey(pKey);
    if (p.chapter_id) union(pKey, `chapter:${p.chapter_id}`);
  }
  for (const t of trackerRows) {
    const tKey = `tracker:${t.id}`;
    ensureKey(tKey);
    if (t.plan_id) union(tKey, `plan:${t.plan_id}`);
    if (t.chapter_id) union(tKey, `chapter:${t.chapter_id}`);
  }
  for (const v of vaultRows) {
    const vKey = `vault:${v.id}`;
    ensureKey(vKey);
    if (v.plan_id) union(vKey, `plan:${v.plan_id}`);
    if (v.finance_tracker_id) union(vKey, `tracker:${v.finance_tracker_id}`);
    if (v.chapter_id) union(vKey, `chapter:${v.chapter_id}`);
  }

  type GroupBucket = {
    chapter: ChapterRow | null;
    plan: (typeof planRows)[number] | null;
    vault: (typeof vaultRows)[number] | null;
    tracker: (typeof trackerRows)[number] | null;
  };

  const buckets = new Map<string, GroupBucket>();
  const ensureBucket = (root: string): GroupBucket => {
    let bucket = buckets.get(root);
    if (!bucket) {
      bucket = { chapter: null, plan: null, vault: null, tracker: null };
      buckets.set(root, bucket);
    }
    return bucket;
  };

  for (const c of chapterRows) {
    ensureBucket(find(`chapter:${c.id}`)).chapter = c;
  }
  for (const p of planRows) {
    ensureBucket(find(`plan:${p.id}`)).plan = p;
  }
  for (const v of vaultRows) {
    ensureBucket(find(`vault:${v.id}`)).vault = v;
  }
  for (const t of trackerRows) {
    ensureBucket(find(`tracker:${t.id}`)).tracker = t;
  }

  const unifiedItems: UnifiedHomeItem[] = [];
  for (const bucket of buckets.values()) {
    const { chapter, plan, vault, tracker } = bucket;
    if (!chapter && !plan && !vault && !tracker) continue;

    const id = chapter
      ? `chapter:${chapter.id}`
      : plan
        ? `plan:${plan.id}`
        : vault
          ? `vault:${vault.id}`
          : `tracker:${tracker!.id}`;

    const mediaMeta = chapter ? chapterMetaById.get(chapter.id) : undefined;
    const countries =
      chapter && getChapterCountries(chapter).length > 0
        ? getChapterCountries(chapter)
        : normalizeCountries(plan?.country ?? vault?.country ?? null);
    const country =
      serializeCountriesLegacy(countries) ??
      chapter?.country ??
      plan?.country ??
      vault?.country ??
      null;
    const region =
      chapter?.region ??
      getPrimaryRegionForCountries(countries) ??
      getRegionForCountry(country);
    const startDate =
      chapter?.event_date ?? plan?.start_date ?? vault?.start_date ?? null;
    const endDate =
      chapter?.end_date ?? plan?.end_date ?? vault?.end_date ?? startDate;
    const createdAt =
      chapter?.created_at ??
      plan?.created_at ??
      vault?.created_at ??
      tracker?.created_at ??
      new Date().toISOString();

    unifiedItems.push({
      id,
      title:
        chapter?.title ||
        plan?.title ||
        vault?.title ||
        tracker?.title ||
        "Untitled Trip",
      subtitle: chapter?.subtitle ?? null,
      country,
      countries,
      region,
      city: chapter?.city ?? null,
      category: chapter?.category ?? null,
      startDate,
      endDate,
      createdAt,
      coverUrl: mediaMeta?.coverUrl ?? null,
      chapter: chapter
        ? {
            id: chapter.id,
            shareToken: chapter.share_token,
            visibility: chapter.visibility,
            photoCount: mediaMeta?.photoCount ?? 0,
            subchapterCount: mediaMeta?.subchapterCount ?? 0,
            viewCount: chapter.view_count,
          }
        : null,
      plan: plan
        ? {
            id: plan.id,
            dayCount: dayCountByPlan.get(plan.id) ?? 0,
          }
        : null,
      vault: vault
        ? {
            id: vault.id,
            bookingCount: bookingCountByVault.get(vault.id) ?? 0,
            needsReviewCount: needsReviewByVault.get(vault.id) ?? 0,
          }
        : null,
      finance: tracker
        ? {
            id: tracker.id,
            baseCurrency: tracker.base_currency,
          }
        : null,
    });
  }

  const standalonePlans = planRows
    .filter((p) => !p.chapter_id)
    .map((p) => ({
      id: p.id,
      title: p.title,
      country: p.country,
      start_date: p.start_date,
      end_date: p.end_date,
    }));

  return (
    <DashboardClient
      items={unifiedItems}
      initialModuleFilter={initialModuleFilter}
      initialStorageBytes={quotaUsage.totalStorageBytes}
      displayName={profile?.display_name?.trim() || null}
      username={profile?.username ?? null}
      avatarUrl={
        profile?.avatar_key ? await generateMediaUrl(profile.avatar_key) : null
      }
      email={user.email ?? null}
      preferredCurrency={profile?.preferred_currency || "SGD"}
      favoriteCountries={profile?.favorite_countries ?? []}
      standalonePlans={standalonePlans}
    />
  );
}

async function loadChapterMediaMeta(
  supabase: Awaited<ReturnType<typeof createClient>>,
  userId: string,
  chapters: ChapterRow[],
): Promise<
  Map<
    string,
    { photoCount: number; subchapterCount: number; coverUrl: string | null }
  >
> {
  const result = new Map<
    string,
    { photoCount: number; subchapterCount: number; coverUrl: string | null }
  >();
  if (chapters.length === 0) return result;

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
        .select(
          "id, chapter_id, thumb_key, display_key, src, is_cover, sort_order, created_at",
          { count: "exact" },
        )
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

  await Promise.all(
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
        subchapters.reduce(
          (total, subchapter) => total + subchapter.photos.length,
          0,
        );

      const coverPhoto = resolveChapterCover(directPhotos, subchapters);
      const coverUrl = coverPhoto
        ? await resolveChapterCoverUrl(coverPhoto)
        : null;

      result.set(chapter.id, {
        photoCount,
        subchapterCount: subchapters.length,
        coverUrl,
      });
    }),
  );

  return result;
}
