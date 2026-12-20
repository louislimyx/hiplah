import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

export type AvailableOfflinePack = {
  packId: string;
  title: string;
  subtitle: string | null;
  dateRange: string | null;
  planId: string | null;
  vaultId: string | null;
  trackerId: string | null;
  summary: {
    planDays?: number;
    vaultBookings?: number;
    vaultFiles?: number;
    financeCurrency?: string;
  };
  updatedAt: string;
};

function formatDateRange(start: string | null, end: string | null): string | null {
  if (!start) return null;
  const fmt = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    if (!y || !m || !d) return iso;
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone: "UTC",
    }).format(new Date(Date.UTC(y, m - 1, d, 12)));
  };
  if (!end || end === start) return fmt(start);
  return `${fmt(start)} - ${fmt(end)}`;
}

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const [
    { data: plans, error: plansErr },
    { data: vaults, error: vaultsErr },
    { data: trackers, error: trackersErr },
    { data: chapters, error: chaptersErr },
    { data: planDays },
    { data: vaultBookings },
    { data: vaultAttachments },
  ] = await Promise.all([
    supabase
      .from("trip_plans")
      .select("id, title, country, start_date, end_date, chapter_id, updated_at")
      .eq("owner_id", user.id),
    supabase
      .from("trip_vaults")
      .select(
        "id, title, country, start_date, end_date, chapter_id, plan_id, finance_tracker_id, updated_at",
      )
      .eq("owner_id", user.id),
    supabase
      .from("expense_trackers")
      .select("id, title, base_currency, chapter_id, plan_id, updated_at")
      .eq("owner_id", user.id),
    supabase
      .from("chapters")
      .select("id, title, country, event_date, end_date")
      .eq("owner_id", user.id)
      .is("parent_chapter_id", null),
    supabase.from("trip_plan_days").select("plan_id"),
    supabase.from("vault_bookings").select("vault_id"),
    supabase
      .from("vault_attachments")
      .select("vault_id")
      .eq("owner_id", user.id),
  ]);

  if (plansErr || vaultsErr || trackersErr || chaptersErr) {
    return NextResponse.json(
      { error: "Unable to load offline packs." },
      { status: 500 },
    );
  }

  const dayCountByPlan = new Map<string, number>();
  for (const row of planDays ?? []) {
    dayCountByPlan.set(row.plan_id, (dayCountByPlan.get(row.plan_id) ?? 0) + 1);
  }
  const bookingCountByVault = new Map<string, number>();
  for (const row of vaultBookings ?? []) {
    bookingCountByVault.set(
      row.vault_id,
      (bookingCountByVault.get(row.vault_id) ?? 0) + 1,
    );
  }
  const fileCountByVault = new Map<string, number>();
  for (const row of vaultAttachments ?? []) {
    fileCountByVault.set(
      row.vault_id,
      (fileCountByVault.get(row.vault_id) ?? 0) + 1,
    );
  }

  const chapterById = new Map((chapters ?? []).map((c) => [c.id, c]));
  const planById = new Map((plans ?? []).map((p) => [p.id, p]));
  const trackerById = new Map((trackers ?? []).map((t) => [t.id, t]));

  // Union-Find grouping across linked Plan / Vault / Expense Tracker / Chapter
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    const p = parent.get(x);
    if (!p || p === x) return x;
    const root = find(p);
    parent.set(x, root);
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(rb, ra);
  };

  for (const p of plans ?? []) {
    const key = `plan:${p.id}`;
    parent.set(key, key);
    if (p.chapter_id) {
      const chKey = `chapter:${p.chapter_id}`;
      if (!parent.has(chKey)) parent.set(chKey, chKey);
      union(key, chKey);
    }
  }

  for (const t of trackers ?? []) {
    const key = `tracker:${t.id}`;
    parent.set(key, key);
    if (t.plan_id) {
      const pKey = `plan:${t.plan_id}`;
      if (!parent.has(pKey)) parent.set(pKey, pKey);
      union(key, pKey);
    }
    if (t.chapter_id) {
      const chKey = `chapter:${t.chapter_id}`;
      if (!parent.has(chKey)) parent.set(chKey, chKey);
      union(key, chKey);
    }
  }

  for (const v of vaults ?? []) {
    const key = `vault:${v.id}`;
    parent.set(key, key);
    if (v.plan_id) {
      const pKey = `plan:${v.plan_id}`;
      if (!parent.has(pKey)) parent.set(pKey, pKey);
      union(key, pKey);
    }
    if (v.finance_tracker_id) {
      const tKey = `tracker:${v.finance_tracker_id}`;
      if (!parent.has(tKey)) parent.set(tKey, tKey);
      union(key, tKey);
    }
    if (v.chapter_id) {
      const chKey = `chapter:${v.chapter_id}`;
      if (!parent.has(chKey)) parent.set(chKey, chKey);
      union(key, chKey);
    }
  }

  type GroupBucket = {
    planId: string | null;
    vaultId: string | null;
    trackerId: string | null;
    chapterId: string | null;
  };

  const groups = new Map<string, GroupBucket>();
  const ensureBucket = (root: string): GroupBucket => {
    let b = groups.get(root);
    if (!b) {
      b = { planId: null, vaultId: null, trackerId: null, chapterId: null };
      groups.set(root, b);
    }
    return b;
  };

  for (const p of plans ?? []) {
    ensureBucket(find(`plan:${p.id}`)).planId = p.id;
  }
  for (const v of vaults ?? []) {
    ensureBucket(find(`vault:${v.id}`)).vaultId = v.id;
  }
  for (const t of trackers ?? []) {
    ensureBucket(find(`tracker:${t.id}`)).trackerId = t.id;
  }
  for (const c of chapters ?? []) {
    const chKey = `chapter:${c.id}`;
    if (parent.has(chKey)) {
      ensureBucket(find(chKey)).chapterId = c.id;
    }
  }

  const vaultById = new Map((vaults ?? []).map((v) => [v.id, v]));
  const packs: AvailableOfflinePack[] = [];

  for (const bucket of groups.values()) {
    if (!bucket.planId && !bucket.vaultId && !bucket.trackerId) continue;

    const plan = bucket.planId ? planById.get(bucket.planId) ?? null : null;
    const vault = bucket.vaultId ? vaultById.get(bucket.vaultId) ?? null : null;
    const tracker = bucket.trackerId
      ? trackerById.get(bucket.trackerId) ?? null
      : null;
    const chapter = bucket.chapterId
      ? chapterById.get(bucket.chapterId) ?? null
      : null;

    // Deterministic packId anchored on primary pillar so bookmarked /offline?trip=... stays stable
    const packId = plan
      ? `trip-${plan.id}`
      : vault
        ? `vault-${vault.id}`
        : `finance-${tracker!.id}`;

    const title =
      plan?.title ||
      vault?.title ||
      chapter?.title ||
      tracker?.title ||
      "Trip Pack";
    const country = plan?.country || vault?.country || chapter?.country || null;
    const startDate =
      plan?.start_date || vault?.start_date || chapter?.event_date || null;
    const endDate =
      plan?.end_date || vault?.end_date || chapter?.end_date || null;
    const dateRange = formatDateRange(startDate, endDate);
    const updatedAt = [plan?.updated_at, vault?.updated_at, tracker?.updated_at]
      .filter((d): d is string => Boolean(d))
      .sort()
      .at(-1) ?? new Date().toISOString();

    packs.push({
      packId,
      title,
      subtitle: country,
      dateRange,
      planId: plan?.id ?? null,
      vaultId: vault?.id ?? null,
      trackerId: tracker?.id ?? null,
      summary: {
        ...(plan ? { planDays: dayCountByPlan.get(plan.id) ?? 0 } : {}),
        ...(vault
          ? {
              vaultBookings: bookingCountByVault.get(vault.id) ?? 0,
              vaultFiles: fileCountByVault.get(vault.id) ?? 0,
            }
          : {}),
        ...(tracker ? { financeCurrency: tracker.base_currency } : {}),
      },
      updatedAt,
    });
  }

  packs.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));

  return NextResponse.json({ packs });
}
