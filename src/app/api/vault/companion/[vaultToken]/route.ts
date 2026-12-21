import { connection } from "next/server";
import { NextResponse } from "next/server";
import {
  loadVaultCompanionDetail,
  requireUnlockedVaultCompanion,
} from "@/lib/vaultCompanionAuth";

type Context = { params: Promise<{ vaultToken: string }> };

export async function GET(_request: Request, context: Context) {
  await connection();
  const { vaultToken } = await context.params;
  const check = await requireUnlockedVaultCompanion(vaultToken);
  if (check.response) return check.response;

  const detail = await loadVaultCompanionDetail(check.auth.vault_id);
  if (!detail) {
    return NextResponse.json(
      { error: "This vault link is not active." },
      { status: 404 },
    );
  }

  return NextResponse.json(detail, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
