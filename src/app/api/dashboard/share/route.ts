import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createServiceClient } from "@/lib/supabase/service";
import { isUuid } from "@/lib/plans";
import {
  hashCompanionPin,
  isValidCompanionPin,
} from "@/lib/unifiedCompanionAuth";
import type { ChapterVisibility, Database } from "@/types/database";

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>;

type ModuleIds = {
  chapterId: string | null;
  planId: string | null;
  vaultId: string | null;
  trackerId: string | null;
};

type CompanionLinkRow = {
  id: string;
  owner_id: string;
  chapter_id: string | null;
  plan_id: string | null;
  finance_tracker_id: string | null;
  vault_id: string | null;
  token: string;
  is_enabled: boolean;
  share_plan: boolean;
  share_finance: boolean;
  share_vault: boolean;
  pin_version: number;
};

type ShareStateResponse = {
  journal: {
    id: string;
    title: string;
    share_token: string;
    visibility: ChapterVisibility;
    allow_downloads: boolean;
  } | null;
  companion: {
    id: string;
    token: string;
    is_enabled: boolean;
    share_plan: boolean;
    share_finance: boolean;
    share_vault: boolean;
    has_pin: boolean;
  } | null;
  companionNeedsSync: boolean;
  singleModuleLinks: {
    plan: { id: string; share_token: string; companion_enabled: boolean } | null;
    finance: { id: string; share_token: string; companion_enabled: boolean } | null;
    vault: { id: string; share_token: string; companion_enabled: boolean } | null;
  };
};

const COMPANION_LINK_SAFE_SELECT =
  "id, owner_id, chapter_id, plan_id, finance_tracker_id, vault_id, token, is_enabled, share_plan, share_finance, share_vault, pin_version";

function parseModuleIds(input: {
  chapterId?: unknown;
  planId?: unknown;
  vaultId?: unknown;
  trackerId?: unknown;
}): ModuleIds {
  return {
    chapterId:
      typeof input.chapterId === "string" && isUuid(input.chapterId)
        ? input.chapterId
        : null,
    planId:
      typeof input.planId === "string" && isUuid(input.planId)
        ? input.planId
        : null,
    vaultId:
      typeof input.vaultId === "string" && isUuid(input.vaultId)
        ? input.vaultId
        : null,
    trackerId:
      typeof input.trackerId === "string" && isUuid(input.trackerId)
        ? input.trackerId
        : null,
  };
}

async function loadOwnedModules(
  supabase: SupabaseServerClient,
  userId: string,
  ids: ModuleIds,
) {
  const [
    { data: chapter },
    { data: plan },
    { data: tracker },
    { data: vault },
  ] = await Promise.all([
    ids.chapterId
      ? supabase
          .from("chapters")
          .select("id, title, share_token, visibility, allow_downloads")
          .eq("id", ids.chapterId)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    ids.planId
      ? supabase
          .from("trip_plans")
          .select("id, share_token, companion_enabled, chapter_id")
          .eq("id", ids.planId)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    ids.trackerId
      ? supabase
          .from("expense_trackers")
          .select("id, share_token, companion_enabled, plan_id, chapter_id")
          .eq("id", ids.trackerId)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    ids.vaultId
      ? supabase
          .from("trip_vaults")
          .select(
            "id, share_token, companion_enabled, plan_id, finance_tracker_id, chapter_id",
          )
          .eq("id", ids.vaultId)
          .eq("owner_id", userId)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const verifiedIds: ModuleIds = {
    chapterId: chapter?.id ?? null,
    planId: plan?.id ?? null,
    vaultId: vault?.id ?? null,
    trackerId: tracker?.id ?? null,
  };

  // Verify supplied modules do not contradict each other's existing trip links
  const hasConflict =
    (plan?.chapter_id &&
      verifiedIds.chapterId &&
      plan.chapter_id !== verifiedIds.chapterId) ||
    (tracker?.plan_id &&
      verifiedIds.planId &&
      tracker.plan_id !== verifiedIds.planId) ||
    (tracker?.chapter_id &&
      verifiedIds.chapterId &&
      tracker.chapter_id !== verifiedIds.chapterId) ||
    (vault?.plan_id &&
      verifiedIds.planId &&
      vault.plan_id !== verifiedIds.planId) ||
    (vault?.finance_tracker_id &&
      verifiedIds.trackerId &&
      vault.finance_tracker_id !== verifiedIds.trackerId) ||
    (vault?.chapter_id &&
      verifiedIds.chapterId &&
      vault.chapter_id !== verifiedIds.chapterId);

  return {
    chapter,
    plan,
    tracker,
    vault,
    verifiedIds,
    hasConflict: Boolean(hasConflict),
  };
}

function isLinkCompatibleWithIds(
  row: CompanionLinkRow,
  ids: ModuleIds,
): boolean {
  if (ids.chapterId && row.chapter_id && row.chapter_id !== ids.chapterId) {
    return false;
  }
  if (ids.planId && row.plan_id && row.plan_id !== ids.planId) {
    return false;
  }
  if (ids.vaultId && row.vault_id && row.vault_id !== ids.vaultId) {
    return false;
  }
  if (
    ids.trackerId &&
    row.finance_tracker_id &&
    row.finance_tracker_id !== ids.trackerId
  ) {
    return false;
  }
  return true;
}

function linkNeedsModuleSync(row: CompanionLinkRow, ids: ModuleIds): boolean {
  return Boolean(
    (ids.chapterId && !row.chapter_id) ||
      (ids.planId && !row.plan_id) ||
      (ids.vaultId && !row.vault_id) ||
      (ids.trackerId && !row.finance_tracker_id),
  );
}

/**
 * Finds an existing companion link using the authenticated user client + RLS.
 * Only matches when all matching rows belong to the same trip (no conflicting
 * module IDs across rows or between a row and the supplied IDs).
 */
async function findCompatibleCompanionLink(
  supabase: SupabaseServerClient,
  userId: string,
  ids: ModuleIds,
): Promise<{ row: CompanionLinkRow | null; conflict: boolean }> {
  const filters: string[] = [];
  if (ids.planId) filters.push(`plan_id.eq.${ids.planId}`);
  if (ids.vaultId) filters.push(`vault_id.eq.${ids.vaultId}`);
  if (ids.trackerId) filters.push(`finance_tracker_id.eq.${ids.trackerId}`);
  if (ids.chapterId) filters.push(`chapter_id.eq.${ids.chapterId}`);
  if (filters.length === 0) return { row: null, conflict: false };

  const { data, error } = await supabase
    .from("trip_companion_links")
    .select(COMPANION_LINK_SAFE_SELECT)
    .eq("owner_id", userId)
    .or(filters.join(","))
    .order("created_at", { ascending: true })
    .limit(10);

  if (error) {
    console.error("[dashboard/share] Failed to query companion links:", error);
    return { row: null, conflict: false };
  }

  const rows = (data ?? []) as CompanionLinkRow[];
  if (rows.length === 0) return { row: null, conflict: false };

  // If multiple distinct links match different supplied modules, never merge them.
  if (rows.length > 1) {
    return { row: null, conflict: true };
  }

  const candidate = rows[0];
  if (!isLinkCompatibleWithIds(candidate, ids)) {
    return { row: null, conflict: true };
  }

  return { row: candidate, conflict: false };
}

/**
 * Checks whether a companion link has a PIN configured.
 * `pin_hash` is revoked from authenticated SELECT, so this narrow boolean check
 * uses the service client after ownership is verified.
 */
async function checkCompanionLinkHasPin(
  linkId: string,
  userId: string,
): Promise<boolean> {
  const service = createServiceClient();
  const { data } = await service
    .from("trip_companion_links")
    .select("pin_hash")
    .eq("id", linkId)
    .eq("owner_id", userId)
    .maybeSingle();
  return Boolean(data?.pin_hash);
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const rawIds = parseModuleIds({
    chapterId: searchParams.get("chapterId"),
    planId: searchParams.get("planId"),
    vaultId: searchParams.get("vaultId"),
    trackerId: searchParams.get("trackerId"),
  });

  const { chapter, plan, tracker, vault, verifiedIds, hasConflict } =
    await loadOwnedModules(supabase, user.id, rawIds);

  if (hasConflict) {
    return NextResponse.json(
      { error: "Selected modules belong to different trips." },
      { status: 409 },
    );
  }

  const hasCompanionTools = Boolean(
    verifiedIds.planId || verifiedIds.vaultId || verifiedIds.trackerId,
  );

  let companionRow: CompanionLinkRow | null = null;
  if (hasCompanionTools) {
    const lookup = await findCompatibleCompanionLink(
      supabase,
      user.id,
      verifiedIds,
    );
    if (lookup.conflict) {
      return NextResponse.json(
        { error: "Selected modules belong to different companion links." },
        { status: 409 },
      );
    }
    companionRow = lookup.row;
  }

  const hasPin = companionRow
    ? await checkCompanionLinkHasPin(companionRow.id, user.id)
    : false;

  const response: ShareStateResponse = {
    journal: chapter
      ? {
          id: chapter.id,
          title: chapter.title,
          share_token: chapter.share_token,
          visibility: chapter.visibility,
          allow_downloads: chapter.allow_downloads,
        }
      : null,
    companion: companionRow
      ? {
          id: companionRow.id,
          token: companionRow.token,
          is_enabled: companionRow.is_enabled,
          share_plan: companionRow.share_plan,
          share_finance: companionRow.share_finance,
          share_vault: companionRow.share_vault,
          has_pin: hasPin,
        }
      : null,
    companionNeedsSync: companionRow
      ? linkNeedsModuleSync(companionRow, verifiedIds)
      : false,
    singleModuleLinks: {
      plan: plan
        ? {
            id: plan.id,
            share_token: plan.share_token,
            companion_enabled: plan.companion_enabled,
          }
        : null,
      finance: tracker
        ? {
            id: tracker.id,
            share_token: tracker.share_token,
            companion_enabled: tracker.companion_enabled,
          }
        : null,
      vault: vault
        ? {
            id: vault.id,
            share_token: vault.share_token,
            companion_enabled: vault.companion_enabled,
          }
        : null,
    },
  };

  return NextResponse.json(response);
}

/**
 * POST /api/dashboard/share
 * Creates a unified companion link for the supplied same-trip modules, or syncs
 * newly added modules onto an existing compatible companion link.
 * Uses the authenticated user client + RLS (no service_role needed).
 */
export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const rawIds = parseModuleIds({
    chapterId: body.chapterId,
    planId: body.planId,
    vaultId: body.vaultId,
    trackerId: body.trackerId,
  });

  const { verifiedIds, hasConflict } = await loadOwnedModules(
    supabase,
    user.id,
    rawIds,
  );

  if (hasConflict) {
    return NextResponse.json(
      { error: "Selected modules belong to different trips." },
      { status: 409 },
    );
  }

  const hasCompanionTools = Boolean(
    verifiedIds.planId || verifiedIds.vaultId || verifiedIds.trackerId,
  );
  if (!hasCompanionTools) {
    return NextResponse.json(
      { error: "At least one Plan, Vault, or Finance module is required." },
      { status: 400 },
    );
  }

  const lookup = await findCompatibleCompanionLink(
    supabase,
    user.id,
    verifiedIds,
  );
  if (lookup.conflict) {
    return NextResponse.json(
      { error: "Selected modules belong to different companion links." },
      { status: 409 },
    );
  }

  let companionRow = lookup.row;

  if (!companionRow) {
    const { data: created, error } = await supabase
      .from("trip_companion_links")
      .insert({
        owner_id: user.id,
        chapter_id: verifiedIds.chapterId,
        plan_id: verifiedIds.planId,
        vault_id: verifiedIds.vaultId,
        finance_tracker_id: verifiedIds.trackerId,
        is_enabled: true,
        share_plan: Boolean(verifiedIds.planId),
        share_finance: Boolean(verifiedIds.trackerId),
        share_vault: Boolean(verifiedIds.vaultId),
      })
      .select(COMPANION_LINK_SAFE_SELECT)
      .single();

    if (error || !created) {
      console.error("[dashboard/share] Failed to create companion link:", error);
      return NextResponse.json(
        { error: "Unable to create companion link." },
        { status: 500 },
      );
    }
    companionRow = created as CompanionLinkRow;
  } else if (linkNeedsModuleSync(companionRow, verifiedIds)) {
    const { data: synced, error } = await supabase
      .from("trip_companion_links")
      .update({
        chapter_id: companionRow.chapter_id ?? verifiedIds.chapterId,
        plan_id: companionRow.plan_id ?? verifiedIds.planId,
        vault_id: companionRow.vault_id ?? verifiedIds.vaultId,
        finance_tracker_id:
          companionRow.finance_tracker_id ?? verifiedIds.trackerId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", companionRow.id)
      .eq("owner_id", user.id)
      .select(COMPANION_LINK_SAFE_SELECT)
      .single();

    if (error || !synced) {
      console.error("[dashboard/share] Failed to sync companion link:", error);
      return NextResponse.json(
        { error: "Unable to sync companion link." },
        { status: 500 },
      );
    }
    companionRow = synced as CompanionLinkRow;
  }

  const hasPin = await checkCompanionLinkHasPin(companionRow.id, user.id);

  return NextResponse.json(
    {
      companion: {
        id: companionRow.id,
        token: companionRow.token,
        is_enabled: companionRow.is_enabled,
        share_plan: companionRow.share_plan,
        share_finance: companionRow.share_finance,
        share_vault: companionRow.share_vault,
        has_pin: hasPin,
      },
      companionNeedsSync: false,
    },
    { status: lookup.row ? 200 : 201 },
  );
}

export async function PATCH(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  // 1. Optional Journal (Chapter) visibility & downloads update
  if (typeof body.chapterId === "string" && isUuid(body.chapterId)) {
    const chapterUpdates: {
      visibility?: ChapterVisibility;
      allow_downloads?: boolean;
    } = {};

    if (
      body.visibility === "private" ||
      body.visibility === "shareable" ||
      body.visibility === "profile"
    ) {
      chapterUpdates.visibility = body.visibility;
    }
    if (typeof body.allowDownloads === "boolean") {
      chapterUpdates.allow_downloads = body.allowDownloads;
    }

    if (Object.keys(chapterUpdates).length > 0) {
      const { error } = await supabase
        .from("chapters")
        .update(chapterUpdates)
        .eq("id", body.chapterId)
        .eq("owner_id", user.id);
      if (error) {
        console.error("[dashboard/share] Failed to update chapter:", error);
        return NextResponse.json(
          { error: "Unable to update chapter settings." },
          { status: 500 },
        );
      }
      revalidatePath("/dashboard");
      revalidatePath(`/dashboard/chapters/${body.chapterId}`);
      revalidatePath("/c", "layout");
    }
  }

  // 2. Optional Companion Link update
  if (typeof body.linkId === "string" && isUuid(body.linkId)) {
    const { data: existing, error: fetchError } = await supabase
      .from("trip_companion_links")
      .select(COMPANION_LINK_SAFE_SELECT)
      .eq("id", body.linkId)
      .eq("owner_id", user.id)
      .maybeSingle();

    if (fetchError) {
      console.error("[dashboard/share] Failed to load companion link:", fetchError);
      return NextResponse.json(
        { error: "Unable to update companion link." },
        { status: 500 },
      );
    }

    if (!existing) {
      return NextResponse.json(
        { error: "Companion link not found." },
        { status: 404 },
      );
    }

    const updates: Database["public"]["Tables"]["trip_companion_links"]["Update"] =
      {
        updated_at: new Date().toISOString(),
      };
    let bumpPinVersion = false;
    let requiresServiceRole = false;

    if (typeof body.isEnabled === "boolean") {
      updates.is_enabled = body.isEnabled;
      bumpPinVersion = true;
      requiresServiceRole = true;
    }
    if (typeof body.sharePlan === "boolean") {
      updates.share_plan = body.sharePlan;
    }
    if (typeof body.shareFinance === "boolean") {
      updates.share_finance = body.shareFinance;
    }
    if (typeof body.shareVault === "boolean") {
      updates.share_vault = body.shareVault;
    }
    if (body.resetToken === true) {
      updates.token = randomBytes(12).toString("hex");
      bumpPinVersion = true;
      requiresServiceRole = true;
    }
    if (body.clearPin === true) {
      updates.pin_hash = null;
      updates.pin_salt = null;
      bumpPinVersion = true;
      requiresServiceRole = true;
    } else if (typeof body.pin === "string" && body.pin.trim()) {
      const trimmedPin = body.pin.trim();
      if (!isValidCompanionPin(trimmedPin)) {
        return NextResponse.json(
          { error: "PIN must be 4 to 8 digits." },
          { status: 400 },
        );
      }
      const { pinHash, pinSalt } = hashCompanionPin(trimmedPin);
      updates.pin_hash = pinHash;
      updates.pin_salt = pinSalt;
      bumpPinVersion = true;
      requiresServiceRole = true;
    }

    if (bumpPinVersion) {
      updates.pin_version = existing.pin_version + 1;
    }

    if (!requiresServiceRole) {
      const { data: updated, error } = await supabase
        .from("trip_companion_links")
        .update(updates)
        .eq("id", existing.id)
        .eq("owner_id", user.id)
        .select(COMPANION_LINK_SAFE_SELECT)
        .single();

      if (error || !updated) {
        console.error("[dashboard/share] Failed to update companion link:", error);
        return NextResponse.json(
          { error: "Unable to update companion link." },
          { status: 500 },
        );
      }

      const hasPin = await checkCompanionLinkHasPin(updated.id, user.id);

      return NextResponse.json({
        companion: {
          id: updated.id,
          token: updated.token,
          is_enabled: updated.is_enabled,
          share_plan: updated.share_plan,
          share_finance: updated.share_finance,
          share_vault: updated.share_vault,
          has_pin: hasPin,
        },
      });
    }

    const service = createServiceClient();
    const { data: updated, error } = await service
      .from("trip_companion_links")
      .update(updates)
      .eq("id", existing.id)
      .eq("owner_id", user.id)
      .select(
        "id, token, is_enabled, share_plan, share_finance, share_vault, pin_hash",
      )
      .single();

    if (error || !updated) {
      console.error("[dashboard/share] Failed to update companion link:", error);
      return NextResponse.json(
        { error: "Unable to update companion link." },
        { status: 500 },
      );
    }

    return NextResponse.json({
      companion: {
        id: updated.id,
        token: updated.token,
        is_enabled: updated.is_enabled,
        share_plan: updated.share_plan,
        share_finance: updated.share_finance,
        share_vault: updated.share_vault,
        has_pin: Boolean(updated.pin_hash),
      },
    });
  }

  return NextResponse.json({ ok: true });
}
