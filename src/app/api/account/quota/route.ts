import { apiErrorResponse } from "@/lib/apiError";
import { NextResponse } from "next/server";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { toAccountQuotaUsage } from "@/lib/quotas";
import { createClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const usage = await getUserQuotaUsage(supabase);
    return NextResponse.json(toAccountQuotaUsage(usage));
  } catch (error) {
    return apiErrorResponse("api/account/quota", error, "Unable to load quota usage.", 500);
  }
}
