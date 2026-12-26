import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import {
  VAULT_SELECT,
  generateVaultShareToken,
  isUuid,
  parseDateOnly,
  parseOptionalText,
  parseRequiredText,
  verifyOwnedVaultLinks,
} from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("trip_vaults")
    .select(VAULT_SELECT)
    .eq("owner_id", user.id)
    .order("start_date", { ascending: false, nullsFirst: false })
    .order("updated_at", { ascending: false });

  if (error) {
    return apiErrorResponse("api/vault", error, "Request failed. Please try again.", 500);
  }

  return NextResponse.json({ vaults: data ?? [] });
}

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
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const titleRes = parseRequiredText(body.title, 120, "Vault title");
  if (!titleRes.ok) {
    return NextResponse.json({ error: titleRes.error }, { status: 400 });
  }

  const country = parseOptionalText(body.country, 80);
  const startDate = parseDateOnly(body.start_date);
  let endDate = parseDateOnly(body.end_date);
  if (startDate && endDate && endDate < startDate) {
    endDate = startDate;
  }

  let planId = body.plan_id ? (isUuid(body.plan_id) ? body.plan_id : null) : null;
  let financeTrackerId = body.finance_tracker_id
    ? isUuid(body.finance_tracker_id)
      ? body.finance_tracker_id
      : null
    : null;
  let chapterId = body.chapter_id
    ? isUuid(body.chapter_id)
      ? body.chapter_id
      : null
    : null;

  if (body.plan_id && !planId) {
    return NextResponse.json({ error: "Invalid plan ID." }, { status: 400 });
  }
  if (body.finance_tracker_id && !financeTrackerId) {
    return NextResponse.json({ error: "Invalid expense tracker ID." }, { status: 400 });
  }
  if (body.chapter_id && !chapterId) {
    return NextResponse.json({ error: "Invalid chapter ID." }, { status: 400 });
  }

  const ownershipCheck = await verifyOwnedVaultLinks(supabase, user.id, {
    planId,
    financeTrackerId,
    chapterId,
  });
  if (!ownershipCheck.ok) {
    return NextResponse.json(
      { error: ownershipCheck.error },
      { status: ownershipCheck.status },
    );
  }

  // Smart sibling auto-pairing (only when sibling is not already linked to another Vault)
  if (planId) {
    const { data: planRow } = await supabase
      .from("trip_plans")
      .select("chapter_id")
      .eq("id", planId)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (!chapterId && planRow?.chapter_id) {
      const { data: used } = await supabase
        .from("trip_vaults")
        .select("id")
        .eq("chapter_id", planRow.chapter_id)
        .maybeSingle();
      if (!used) chapterId = planRow.chapter_id;
    }
    if (!financeTrackerId) {
      const { data: finRow } = await supabase
        .from("expense_trackers")
        .select("id")
        .eq("plan_id", planId)
        .eq("owner_id", user.id)
        .maybeSingle();
      if (finRow) {
        const { data: used } = await supabase
          .from("trip_vaults")
          .select("id")
          .eq("finance_tracker_id", finRow.id)
          .maybeSingle();
        if (!used) financeTrackerId = finRow.id;
      }
    }
  } else if (financeTrackerId) {
    const { data: finRow } = await supabase
      .from("expense_trackers")
      .select("plan_id, chapter_id")
      .eq("id", financeTrackerId)
      .eq("owner_id", user.id)
      .maybeSingle();
    if (!planId && finRow?.plan_id) {
      const { data: used } = await supabase
        .from("trip_vaults")
        .select("id")
        .eq("plan_id", finRow.plan_id)
        .maybeSingle();
      if (!used) planId = finRow.plan_id;
    }
    if (!chapterId && finRow?.chapter_id) {
      const { data: used } = await supabase
        .from("trip_vaults")
        .select("id")
        .eq("chapter_id", finRow.chapter_id)
        .maybeSingle();
      if (!used) chapterId = finRow.chapter_id;
    }
  }

  const shareToken = generateVaultShareToken();

  const { data, error } = await supabase
    .from("trip_vaults")
    .insert({
      owner_id: user.id,
      title: titleRes.value,
      country,
      start_date: startDate,
      end_date: endDate,
      plan_id: planId,
      finance_tracker_id: financeTrackerId,
      chapter_id: chapterId,
      share_token: shareToken,
      companion_enabled: false,
      pin_version: 1,
    })
    .select(VAULT_SELECT)
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "That Plan, Expense Tracker, or Chapter is already linked to another Vault." },
        { status: 409 },
      );
    }
    return apiErrorResponse("api/vault", error, "Request failed. Please try again.", 400);
  }

  return NextResponse.json({ vault: data, vaultId: data.id }, { status: 201 });
}
