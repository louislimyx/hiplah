import { isValidDateString } from "@/lib/dates";
import { companionUnauthorized, resolveCompanionAccess } from "@/lib/planCompanionServer";
import { isUuid, parseOptionalText, parseRequiredText, readJson } from "@/lib/plans";
import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";

type Context = { params: Promise<{ planToken: string; dayId: string }> };

export async function PATCH(request: Request, context: Context) {
  const { planToken, dayId } = await context.params;
  const access = await resolveCompanionAccess(planToken);
  if (!access.plan) {
    return Response.json({ error: "This trip plan link is not active." }, { status: 404 });
  }
  if (!access.isOwner && !access.session) return companionUnauthorized(access.plan);
  if (!isUuid(dayId)) return Response.json({ error: "Invalid day ID." }, { status: 400 });
  const input = await readJson(request);
  if (!input) return Response.json({ error: "Invalid request body." }, { status: 400 });
  const title = parseRequiredText(input.title, "Day title");
  if ("error" in title) return Response.json({ error: title.error }, { status: 400 });
  if (title.value.length > MAX_CHAPTER_TITLE_LENGTH) {
    return Response.json(
      { error: `Day title must be ${MAX_CHAPTER_TITLE_LENGTH} characters or fewer.` },
      { status: 400 },
    );
  }
  const summary = parseOptionalText(input.summary, "Summary");
  const date = parseOptionalText(input.planDate ?? input.plan_date, "Plan date");
  if ("error" in summary) return Response.json({ error: summary.error }, { status: 400 });
  if ("error" in date) return Response.json({ error: date.error }, { status: 400 });
  if (date.value && !isValidDateString(date.value)) {
    return Response.json({ error: "Enter a valid plan date." }, { status: 400 });
  }
  const { data: day, error } = await access.supabase.rpc(
    "companion_update_trip_plan_day",
    {
      p_plan_id: access.plan.id,
      p_day_id: dayId,
      p_title: title.value,
      p_plan_date: date.value ?? null,
      p_summary: summary.value ?? null,
    },
  );
  if (error) return Response.json({ error: error.message }, { status: 400 });
  return Response.json({ day });
}
