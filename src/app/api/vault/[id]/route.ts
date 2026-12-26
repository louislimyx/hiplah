import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { deleteVaultR2ObjectsInBatches } from "@/lib/r2";
import {
  VAULT_SELECT,
  getOwnedVault,
  isUuid,
  loadVaultDetail,
  parseDateOnly,
  parseOptionalText,
  parseRequiredText,
  verifyOwnedVaultLinks,
} from "@/lib/vault";
import { createClient } from "@/lib/supabase/server";
import type { Database } from "@/types/database";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const detail = await loadVaultDetail(supabase, user.id, id);
    if (!detail) {
      return NextResponse.json({ error: "Vault not found." }, { status: 404 });
    }
    return NextResponse.json(detail);
  } catch (error) {
    return apiErrorResponse("api/vault/[id]", error, "Unable to load Vault.", 500);
  }
}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const existing = await getOwnedVault(supabase, user.id, id);
  if (!existing) {
    return NextResponse.json({ error: "Vault not found." }, { status: 404 });
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON request." }, { status: 400 });
  }

  const updates: Database["public"]["Tables"]["trip_vaults"]["Update"] = {
    updated_at: new Date().toISOString(),
  };

  if ("title" in body) {
    const titleRes = parseRequiredText(body.title, 120, "Vault title");
    if (!titleRes.ok) {
      return NextResponse.json({ error: titleRes.error }, { status: 400 });
    }
    updates.title = titleRes.value;
  }
  if ("country" in body) {
    updates.country = parseOptionalText(body.country, 80);
  }
  if ("start_date" in body) {
    updates.start_date = parseDateOnly(body.start_date);
  }
  if ("end_date" in body) {
    updates.end_date = parseDateOnly(body.end_date);
  }
  if ("plan_id" in body) {
    if (body.plan_id === null || body.plan_id === "") {
      updates.plan_id = null;
    } else if (isUuid(body.plan_id)) {
      updates.plan_id = body.plan_id;
    } else {
      return NextResponse.json({ error: "Invalid plan ID." }, { status: 400 });
    }
  }
  if ("finance_tracker_id" in body) {
    if (body.finance_tracker_id === null || body.finance_tracker_id === "") {
      updates.finance_tracker_id = null;
    } else if (isUuid(body.finance_tracker_id)) {
      updates.finance_tracker_id = body.finance_tracker_id;
    } else {
      return NextResponse.json({ error: "Invalid expense tracker ID." }, { status: 400 });
    }
  }
  if ("chapter_id" in body) {
    if (body.chapter_id === null || body.chapter_id === "") {
      updates.chapter_id = null;
    } else if (isUuid(body.chapter_id)) {
      updates.chapter_id = body.chapter_id;
    } else {
      return NextResponse.json({ error: "Invalid chapter ID." }, { status: 400 });
    }
  }

  const ownershipCheck = await verifyOwnedVaultLinks(supabase, user.id, {
    planId: updates.plan_id ?? null,
    financeTrackerId: updates.finance_tracker_id ?? null,
    chapterId: updates.chapter_id ?? null,
  });
  if (!ownershipCheck.ok) {
    return NextResponse.json(
      { error: ownershipCheck.error },
      { status: ownershipCheck.status },
    );
  }

  const { data, error } = await supabase
    .from("trip_vaults")
    .update(updates)
    .eq("id", existing.id)
    .eq("owner_id", user.id)
    .select(VAULT_SELECT)
    .single();

  if (error) {
    if (error.code === "23505") {
      return NextResponse.json(
        { error: "That Plan, Expense Tracker, or Chapter is already linked to another Vault." },
        { status: 409 },
      );
    }
    return apiErrorResponse("api/vault/[id]", error, "Request failed. Please try again.", 400);
  }

  return NextResponse.json({ vault: data });
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
  }

  const existing = await getOwnedVault(supabase, user.id, id);
  if (!existing) {
    return NextResponse.json({ error: "Vault not found." }, { status: 404 });
  }

  const { data: attachments } = await supabase
    .from("vault_attachments")
    .select("r2_key")
    .eq("vault_id", existing.id)
    .eq("owner_id", user.id);

  const r2Keys = (attachments ?? []).map((att) => att.r2_key);

  const { error } = await supabase
    .from("trip_vaults")
    .delete()
    .eq("id", existing.id)
    .eq("owner_id", user.id);

  if (error) {
    return apiErrorResponse("api/vault/[id]", error, "Request failed. Please try again.", 500);
  }

  if (r2Keys.length > 0) {
    await deleteVaultR2ObjectsInBatches(r2Keys);
  }

  return NextResponse.json({ deletedId: existing.id });
}
