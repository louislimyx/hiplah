import { redirect } from "next/navigation";
import { connection } from "next/server";
import { Suspense } from "react";
import { generateMediaUrl, resolveChapterCoverUrl } from "@/lib/r2";
import {
  fetchRowsInChunks,
  groupBy,
  resolveChapterCover,
} from "@/lib/data/chapters";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { toAccountQuotaUsage } from "@/lib/quotas";
import { VAULT_SELECT } from "@/lib/vault";
import type {
  VaultLinkableChapterOption,
  VaultLinkableFinanceOption,
  VaultLinkablePlanOption,
  VaultSummary,
} from "@/lib/vault-types";
import { createClient } from "@/lib/supabase/server";
import VaultHub from "@/components/VaultHub";

function getServerNowMs(): number {
  return Date.now();
}

export default function VaultHubPage({
  searchParams,
}: {
  searchParams: Promise<{
    linkPlan?: string;
    linkFinance?: string;
    linkTracker?: string;
    linkChapter?: string;
  }>;
}) {
  return (
    <Suspense fallback={<main className="route-loading">Loading vault...</main>}>
      <VaultHubContent searchParams={searchParams} />
    </Suspense>
  );
}

async function VaultHubContent({
  searchParams,
}: {
  searchParams: Promise<{
    linkPlan?: string;
    linkFinance?: string;
    linkTracker?: string;
    linkChapter?: string;
  }>;
}) {
  await connection();
  const params = await searchParams;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const [
    { data: vaults, error: vaultsError },
    { data: profile, error: profileError },
    { data: plans, error: plansError },
    { data: finances, error: financesError },
    { data: chapters, error: chaptersError },
    quotaUsage,
  ] = await Promise.all([
    supabase
      .from("trip_vaults")
      .select(VAULT_SELECT)
      .eq("owner_id", user.id)
      .order("start_date", { ascending: false, nullsFirst: false })
      .order("updated_at", { ascending: false }),
    supabase
      .from("profiles")
      .select("display_name, username, avatar_key, favorite_countries")
      .eq("id", user.id)
      .maybeSingle(),
    supabase
      .from("trip_plans")
      .select("id, title, country, start_date, end_date, chapter_id")
      .eq("owner_id", user.id)
      .order("start_date", { ascending: false, nullsFirst: false }),
    supabase
      .from("expense_trackers")
      .select("id, title, base_currency, plan_id, chapter_id")
      .eq("owner_id", user.id)
      .order("updated_at", { ascending: false }),
    supabase
      .from("chapters")
      .select("id, title, share_token, country, event_date, end_date")
      .eq("owner_id", user.id)
      .is("parent_chapter_id", null)
      .order("event_date", { ascending: false, nullsFirst: false }),
    getUserQuotaUsage(supabase),
  ]);

  if (vaultsError) throw new Error(`Unable to load vaults: ${vaultsError.message}`);
  if (profileError) throw new Error(`Unable to load profile: ${profileError.message}`);
  if (plansError || financesError || chaptersError) {
    throw new Error("Unable to load linked hiplah items.");
  }

  const vaultRows = vaults ?? [];
  const vaultIds = vaultRows.map((v) => v.id);

  const { data: bookingRows } =
    vaultIds.length > 0
      ? await supabase
          .from("vault_bookings")
          .select(
            "id, vault_id, title, status, visibility, start_at, timezone, free_cancel_until",
          )
          .in("vault_id", vaultIds)
          .order("start_at", { ascending: true, nullsFirst: false })
      : { data: [] };

  const bookingsByVault = groupBy(bookingRows ?? [], (b) => b.vault_id);

  // Resolve private cover thumbnails from linked chapters (never exposed externally)
  const linkedChapterIds = vaultRows
    .map((v) => v.chapter_id)
    .filter((id): id is string => Boolean(id));

  const { data: linkedSubchapters } =
    linkedChapterIds.length > 0
      ? await supabase
          .from("chapters")
          .select("id, parent_chapter_id, sort_order, created_at")
          .in("parent_chapter_id", linkedChapterIds)
          .order("sort_order", { ascending: true })
      : { data: [] };

  const photoChapterIds = [
    ...linkedChapterIds,
    ...(linkedSubchapters ?? []).map((c) => c.id),
  ];

  const { data: coverPhotos } =
    photoChapterIds.length > 0
      ? await fetchRowsInChunks(photoChapterIds, (chunk, from, to) =>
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
        )
      : { data: [] };

  const photosByChapter = groupBy(coverPhotos ?? [], (p) => p.chapter_id);
  const subchaptersByChapter = groupBy(
    linkedSubchapters ?? [],
    (c) => c.parent_chapter_id ?? "",
  );
  const coverUrls = new Map<string, string>();

  await Promise.all(
    linkedChapterIds.map(async (chapterId) => {
      const subchapters = (subchaptersByChapter.get(chapterId) ?? []).map(
        (sub) => ({
          ...sub,
          photos: photosByChapter.get(sub.id) ?? [],
        }),
      );
      const cover = resolveChapterCover(
        photosByChapter.get(chapterId) ?? [],
        subchapters,
      );
      if (!cover) return;
      const url = await resolveChapterCoverUrl(cover);
      if (url) coverUrls.set(chapterId, url);
    }),
  );

  const planById = new Map((plans ?? []).map((p) => [p.id, p]));
  const financeById = new Map((finances ?? []).map((f) => [f.id, f]));
  const chapterById = new Map((chapters ?? []).map((c) => [c.id, c]));

  const vaultByPlanId = new Map<string, string>();
  const vaultByFinanceId = new Map<string, string>();
  const vaultByChapterId = new Map<string, string>();
  for (const v of vaultRows) {
    if (v.plan_id) vaultByPlanId.set(v.plan_id, v.id);
    if (v.finance_tracker_id) vaultByFinanceId.set(v.finance_tracker_id, v.id);
    if (v.chapter_id) vaultByChapterId.set(v.chapter_id, v.id);
  }

  const nowMs = getServerNowMs();
  const initialVaults: VaultSummary[] = vaultRows.map((v) => {
    const vBookings = bookingsByVault.get(v.id) ?? [];
    const activeBookings = vBookings.filter((b) => b.status !== "cancelled");
    const sharedCount = vBookings.filter((b) => b.visibility === "shared").length;
    const freeCancelUpcomingCount = activeBookings.filter(
      (b) => b.free_cancel_until && new Date(b.free_cancel_until).getTime() > nowMs,
    ).length;
    const nextBooking =
      activeBookings.find(
        (b) => b.start_at && new Date(b.start_at).getTime() >= nowMs - 2 * 60 * 60 * 1000,
      ) ?? activeBookings[0] ?? null;

    const linkedPlan = v.plan_id ? planById.get(v.plan_id) ?? null : null;
    const linkedFinance = v.finance_tracker_id
      ? financeById.get(v.finance_tracker_id) ?? null
      : null;
    const linkedChapter = v.chapter_id ? chapterById.get(v.chapter_id) ?? null : null;

    return {
      ...v,
      booking_count: vBookings.length,
      shared_count: sharedCount,
      free_cancel_upcoming_count: freeCancelUpcomingCount,
      next_booking_title: nextBooking?.title ?? null,
      next_booking_start_at: nextBooking?.start_at ?? null,
      next_booking_timezone: nextBooking?.timezone ?? null,
      linked_plan: linkedPlan
        ? {
            id: linkedPlan.id,
            title: linkedPlan.title,
            country: linkedPlan.country,
            start_date: linkedPlan.start_date,
            end_date: linkedPlan.end_date,
          }
        : null,
      linked_finance: linkedFinance
        ? {
            id: linkedFinance.id,
            title: linkedFinance.title,
            base_currency: linkedFinance.base_currency,
          }
        : null,
      linked_chapter: linkedChapter
        ? {
            id: linkedChapter.id,
            title: linkedChapter.title,
            share_token: linkedChapter.share_token,
            country: linkedChapter.country,
          }
        : null,
      coverThumbnailUrl: v.chapter_id ? coverUrls.get(v.chapter_id) ?? null : null,
    };
  });

  const availablePlans: VaultLinkablePlanOption[] = (plans ?? []).map((p) => ({
    ...p,
    linked_vault_id: vaultByPlanId.get(p.id) ?? null,
  }));
  const availableFinances: VaultLinkableFinanceOption[] = (finances ?? []).map(
    (f) => ({
      ...f,
      linked_vault_id: vaultByFinanceId.get(f.id) ?? null,
    }),
  );
  const availableChapters: VaultLinkableChapterOption[] = (chapters ?? []).map(
    (c) => ({
      id: c.id,
      title: c.title,
      country: c.country,
      event_date: c.event_date,
      end_date: c.end_date,
      linked_vault_id: vaultByChapterId.get(c.id) ?? null,
    }),
  );

  return (
    <VaultHub
      initialVaults={initialVaults}
      availablePlans={availablePlans}
      availableFinances={availableFinances}
      availableChapters={availableChapters}
      favoriteCountries={profile?.favorite_countries ?? []}
      initialLinkPlanId={params.linkPlan}
      initialLinkFinanceId={params.linkTracker ?? params.linkFinance}
      initialLinkChapterId={params.linkChapter}
      displayName={profile?.display_name?.trim() || null}
      username={profile?.username ?? null}
      avatarUrl={
        profile?.avatar_key ? await generateMediaUrl(profile.avatar_key) : null
      }
      email={user.email ?? null}
      quota={toAccountQuotaUsage(quotaUsage)}
    />
  );
}
