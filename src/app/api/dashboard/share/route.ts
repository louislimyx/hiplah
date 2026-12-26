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
  singleModuleLinks: {
    plan: { id: string; share_token: string; companion_enabled: boolean } | null;
    finance: { id: string; share_token: string; companion_enabled: boolean } | null;
    vault: { id: string; share_token: string; companion_enabled: boolean } | null;
  };
};

async function findExistingCompanionLink(
  userId: string,
  ids: {
    chapterId: string | null;
    planId: string | null;
    vaultId: string | null;
    trackerId: string | null;
  },
) {
  const filters: string[] = [];
  if (ids.planId) filters.push(`plan_id.eq.${ids.planId}`);
  if (ids.vaultId) filters.push(`vault_id.eq.${ids.vaultId}`);
  if (ids.trackerId) filters.push(`finance_tracker_id.eq.${ids.trackerId}`);
  if (ids.chapterId) filters.push(`chapter_id.eq.${ids.chapterId}`);
  if (filters.length === 0) return null;

  const service = createServiceClient();
  const { data } = await service
    .from("trip_companion_links")
    .select(
      "id, owner_id, chapter_id, plan_id, finance_tracker_id, vault_id, token, is_enabled, share_plan, share_finance, share_vault, pin_hash, pin_version",
    )
    .eq("owner_id", userId)
    .or(filters.join(","))
    .order("created_at", { ascending: true })
    .limit(1)
    .maybeSingle();

  return data ?? null;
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
  const rawChapterId = searchParams.get("chapterId");
  const rawPlanId = searchParams.get("planId");
  const rawVaultId = searchParams.get("vaultId");
  const rawTrackerId = searchParams.get("trackerId");

  const chapterId = rawChapterId && isUuid(rawChapterId) ? rawChapterId : null;
  const planId = rawPlanId && isUuid(rawPlanId) ? rawPlanId : null;
  const vaultId = rawVaultId && isUuid(rawVaultId) ? rawVaultId : null;
  const trackerId = rawTrackerId && isUuid(rawTrackerId) ? rawTrackerId : null;

  const [
    { data: chapter },
    { data: plan },
    { data: tracker },
    { data: vault },
  ] = await Promise.all([
    chapterId
      ? supabase
          .from("chapters")
          .select("id, title, share_token, visibility, allow_downloads")
          .eq("id", chapterId)
          .eq("owner_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    planId
      ? supabase
          .from("trip_plans")
          .select("id, share_token, companion_enabled")
          .eq("id", planId)
          .eq("owner_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    trackerId
      ? supabase
          .from("expense_trackers")
          .select("id, share_token, companion_enabled")
          .eq("id", trackerId)
          .eq("owner_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
    vaultId
      ? supabase
          .from("trip_vaults")
          .select("id, share_token, companion_enabled")
          .eq("id", vaultId)
          .eq("owner_id", user.id)
          .maybeSingle()
      : Promise.resolve({ data: null }),
  ]);

  const verifiedIds = {
    chapterId: chapter?.id ?? null,
    planId: plan?.id ?? null,
    vaultId: vault?.id ?? null,
    trackerId: tracker?.id ?? null,
  };

  const hasCompanionTools = Boolean(
    verifiedIds.planId || verifiedIds.vaultId || verifiedIds.trackerId,
  );

  let companionRow = hasCompanionTools
    ? await findExistingCompanionLink(user.id, verifiedIds)
    : null;

  if (hasCompanionTools && !companionRow) {
    const service = createServiceClient();
    const { data: created } = await service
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
      .select(
        "id, owner_id, chapter_id, plan_id, finance_tracker_id, vault_id, token, is_enabled, share_plan, share_finance, share_vault, pin_hash, pin_version",
      )
      .single();
    companionRow = created ?? null;
  } else if (
    companionRow &&
    (companionRow.chapter_id !== verifiedIds.chapterId ||
      companionRow.plan_id !== verifiedIds.planId ||
      companionRow.vault_id !== verifiedIds.vaultId ||
      companionRow.finance_tracker_id !== verifiedIds.trackerId)
  ) {
    // Keep linked foreign keys synchronized when new modules are added to a trip
    const service = createServiceClient();
    const { data: synced } = await service
      .from("trip_companion_links")
      .update({
        chapter_id: verifiedIds.chapterId ?? companionRow.chapter_id,
        plan_id: verifiedIds.planId ?? companionRow.plan_id,
        vault_id: verifiedIds.vaultId ?? companionRow.vault_id,
        finance_tracker_id:
          verifiedIds.trackerId ?? companionRow.finance_tracker_id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", companionRow.id)
      .eq("owner_id", user.id)
      .select(
        "id, owner_id, chapter_id, plan_id, finance_tracker_id, vault_id, token, is_enabled, share_plan, share_finance, share_vault, pin_hash, pin_version",
      )
      .single();
    if (synced) companionRow = synced;
  }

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
          has_pin: Boolean(companionRow.pin_hash),
        }
      : null,
    singleModuleLinks: {
      plan: plan ?? null,
      finance: tracker ?? null,
      vault: vault ?? null,
    },
  };

  return NextResponse.json(response);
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
        return NextResponse.json({ error: error.message }, { status: 500 });
      }
      revalidatePath("/dashboard");
      revalidatePath(`/dashboard/chapters/${body.chapterId}`);
      revalidatePath("/c", "layout");
    }
  }

  // 2. Optional Companion Link update
  if (typeof body.linkId === "string" && isUuid(body.linkId)) {
    const service = createServiceClient();
    const { data: existing } = await service
      .from("trip_companion_links")
      .select("id, owner_id, pin_version")
      .eq("id", body.linkId)
      .eq("owner_id", user.id)
      .maybeSingle();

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

    if (typeof body.isEnabled === "boolean") {
      updates.is_enabled = body.isEnabled;
      bumpPinVersion = true;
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
    }
    if (body.clearPin === true) {
      updates.pin_hash = null;
      updates.pin_salt = null;
      bumpPinVersion = true;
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
    }

    if (bumpPinVersion) {
      updates.pin_version = existing.pin_version + 1;
    }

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
      return NextResponse.json(
        { error: error?.message ?? "Unable to update companion link." },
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
