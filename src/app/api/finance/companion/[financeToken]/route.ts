import {
  loadFinanceCompanionDetail,
  requireUnlockedFinanceCompanion,
} from "@/lib/financeCompanionAuth";

type Context = { params: Promise<{ financeToken: string }> };

export async function GET(_request: Request, context: Context) {
  const { financeToken } = await context.params;
  const check = await requireUnlockedFinanceCompanion(financeToken);
  if (check.response) return check.response;

  const detail = await loadFinanceCompanionDetail(check.auth.tracker_id);
  if (!detail) {
    return Response.json(
      { error: "Expense tracker not found." },
      { status: 404 },
    );
  }

  return Response.json(detail);
}
