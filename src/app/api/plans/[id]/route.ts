import { apiErrorResponse } from "@/lib/apiError";
import { fetchRowsInChunks } from "@/lib/data/chapters";
import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";
import {
  getOwnedPlan,
  getPlanContents,
  parseOptionalText,
  parsePlanDates,
  parseRequiredText,
  PLAN_SELECT,
  readJson,
} from "@/lib/plans";
import { createServiceClient } from "@/lib/supabase/service";

type Context = { params: Promise<{ id: string }> };

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;

  const contents = await getPlanContents(owned.supabase, [owned.plan.id]);
  if (contents.error) {
    return apiErrorResponse("api/plans/[id]", contents.error, "Unable to load plan.", 500);
  }
  const linkedChapterId = owned.plan.chapter_id;
  const linkedSubchapterIds = contents.days
    .map((day) => day.linked_subchapter_id)
    .filter((value): value is string => Boolean(value));
  const [
    { data: linkedChapter, error: chapterError },
    { count: linkedSubchapterCount, error: subchapterCountError },
    { data: chapters, error: chaptersError },
    { data: linkedSubchapters, error: subchapterError },
    { data: photos, error: photoError },
  ] = await Promise.all([
    linkedChapterId
      ? owned.supabase
          .from("chapters")
          .select(
            "id, title, share_token, country, category, event_date, end_date",
          )
          .eq("id", linkedChapterId)
          .eq("owner_id", owned.user.id)
          .maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    linkedChapterId
      ? owned.supabase
          .from("chapters")
          .select("id", { count: "exact", head: true })
          .eq("parent_chapter_id", linkedChapterId)
          .eq("owner_id", owned.user.id)
      : Promise.resolve({ count: 0, error: null }),
    owned.supabase
      .from("chapters")
      .select(
        "id, title, share_token, country, category, event_date, end_date",
      )
      .eq("owner_id", owned.user.id)
      .is("parent_chapter_id", null)
      .order("title", { ascending: true }),
    linkedSubchapterIds.length
      ? owned.supabase
          .from("chapters")
          .select("id, title, event_date, sort_order")
          .in("id", linkedSubchapterIds)
          .eq("owner_id", owned.user.id)
      : Promise.resolve({ data: [], error: null }),
    linkedSubchapterIds.length
      ? fetchRowsInChunks<{ chapter_id: string }>(
          linkedSubchapterIds,
          (chunk, from, to) =>
            owned.supabase
              .from("photos")
              .select("chapter_id", { count: "exact" })
              .in("chapter_id", chunk)
              .order("id", { ascending: true })
              .range(from, to),
        )
      : Promise.resolve({ data: [] as { chapter_id: string }[], error: null }),
  ]);
  const loadError =
    chapterError ??
    subchapterCountError ??
    chaptersError ??
    subchapterError ??
    photoError;
  if (loadError) {
    return apiErrorResponse("api/plans/[id]", loadError, "Request failed. Please try again.", 500);
  }
  const { data: linkedPlans, error: linkedPlanError } = await owned.supabase
    .from("trip_plans")
    .select("chapter_id")
    .eq("owner_id", owned.user.id)
    .not("chapter_id", "is", null);
  if (linkedPlanError) {
    return apiErrorResponse("api/plans/[id]", linkedPlanError, "Request failed. Please try again.", 500);
  }
  const serviceSupabase = createServiceClient();
  const [
    { data: companionAuth, error: companionError },
    { data: financeTrackers, error: financeError },
    { data: vaults, error: vaultError },
  ] = await Promise.all([
    serviceSupabase.rpc("get_trip_plan_companion_auth", {
      p_share_token: owned.plan.share_token,
    }),
    linkedChapterId
      ? owned.supabase
          .from("expense_trackers")
          .select("id, title, plan_id")
          .eq("owner_id", owned.user.id)
          .or(`plan_id.eq.${owned.plan.id},chapter_id.eq.${linkedChapterId}`)
          .limit(2)
      : owned.supabase
          .from("expense_trackers")
          .select("id, title, plan_id")
          .eq("owner_id", owned.user.id)
          .eq("plan_id", owned.plan.id)
          .limit(1),
    linkedChapterId
      ? owned.supabase
          .from("trip_vaults")
          .select("id, title, plan_id")
          .eq("owner_id", owned.user.id)
          .or(`plan_id.eq.${owned.plan.id},chapter_id.eq.${linkedChapterId}`)
          .limit(2)
      : owned.supabase
          .from("trip_vaults")
          .select("id, title, plan_id")
          .eq("owner_id", owned.user.id)
          .eq("plan_id", owned.plan.id)
          .limit(1),
  ]);
  if (companionError) {
    return apiErrorResponse("api/plans/[id]", companionError, "Request failed. Please try again.", 500);
  }
  const linkedFinanceRow = financeError
    ? null
    : (financeTrackers ?? []).find((t) => t.plan_id === owned.plan.id) ??
      financeTrackers?.[0] ??
      null;
  const linkedVaultRow = vaultError
    ? null
    : (vaults ?? []).find((v) => v.plan_id === owned.plan.id) ??
      vaults?.[0] ??
      null;
  const unavailableIds = new Set(
    (linkedPlans ?? [])
      .map((item) => item.chapter_id)
      .filter((value): value is string => Boolean(value)),
  );
  return Response.json({
    plan: {
      ...owned.plan,
      has_pin: Boolean(
        companionAuth?.[0]?.pin_hash && companionAuth?.[0]?.pin_salt,
      ),
      linked_chapter: linkedChapter
        ? {
            ...linkedChapter,
            subchapter_count: linkedSubchapterCount ?? 0,
          }
        : null,
    },
    days: contents.days.map((day) => {
      const linkedSub = day.linked_subchapter_id
        ? linkedSubchapters?.find(
            (chapter) => chapter.id === day.linked_subchapter_id,
          )
        : null;
      return {
        ...day,
        linked_subchapter: day.linked_subchapter_id
          ? {
              id: day.linked_subchapter_id,
              title: linkedSub?.title ?? "Subchapter",
              event_date: linkedSub?.event_date ?? null,
              sort_order: linkedSub?.sort_order ?? undefined,
              photo_count:
                photos?.filter(
                  (photo) => photo.chapter_id === day.linked_subchapter_id,
                ).length ?? 0,
            }
          : null,
      };
    }),
    stops: contents.stops,
    unlinkedChapters: (chapters ?? []).filter(
      (chapter) => !unavailableIds.has(chapter.id),
    ),
    linkedFinanceTracker: linkedFinanceRow
      ? { id: linkedFinanceRow.id, title: linkedFinanceRow.title }
      : null,
    linkedVault: linkedVaultRow
      ? { id: linkedVaultRow.id, title: linkedVaultRow.title }
      : null,
  });
}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const update: {
    title?: string;
    country?: string | null;
    start_date?: string | null;
    end_date?: string | null;
    show_on_chapter?: boolean;
    updated_at: string;
  } = { updated_at: new Date().toISOString() };
  if (input.title !== undefined) {
    const title = parseRequiredText(input.title, "Title");
    if ("error" in title) {
      return Response.json({ error: title.error }, { status: 400 });
    }
    if (title.value.length > MAX_CHAPTER_TITLE_LENGTH) {
      return Response.json(
        { error: `Title must be ${MAX_CHAPTER_TITLE_LENGTH} characters or fewer.` },
        { status: 400 },
      );
    }
    update.title = title.value;
  }
  if (input.country !== undefined) {
    const country = parseOptionalText(input.country, "Country");
    if ("error" in country) {
      return Response.json({ error: country.error }, { status: 400 });
    }
    update.country = country.value;
  }
  const inputStart =
    input.startDate !== undefined ? input.startDate : input.start_date;
  const inputEnd = input.endDate !== undefined ? input.endDate : input.end_date;
  if (input.startDate !== undefined || input.start_date !== undefined ||
      input.endDate !== undefined || input.end_date !== undefined) {
    const dates = parsePlanDates(
      inputStart === undefined ? owned.plan.start_date : inputStart,
      inputEnd === undefined ? owned.plan.end_date : inputEnd,
    );
    if ("error" in dates) {
      return Response.json({ error: dates.error }, { status: 400 });
    }
    update.start_date = dates.start;
    update.end_date = dates.end;
  }
  for (const [field, value] of [
    ["show_on_chapter", input.showOnChapter ?? input.show_on_chapter],
  ] as const) {
    if (value !== undefined) {
      if (typeof value !== "boolean") {
        return Response.json(
          { error: "Plan settings must be true or false." },
          { status: 400 },
        );
      }
      update[field] = value;
    }
  }
  if (update.show_on_chapter && !owned.plan.chapter_id) {
    return Response.json(
      { error: "Link a chapter before showing the plan on it." },
      { status: 409 },
    );
  }

  const { data: plan, error } = await owned.supabase
    .from("trip_plans")
    .update(update)
    .eq("id", owned.plan.id)
    .eq("owner_id", owned.user.id)
    .select(PLAN_SELECT)
    .single();
  if (error) return apiErrorResponse("api/plans/[id]", error, "Request failed. Please try again.", 500);
  return Response.json({ plan });
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;

  const { error } = await owned.supabase
    .from("trip_plans")
    .delete()
    .eq("id", owned.plan.id)
    .eq("owner_id", owned.user.id);
  if (error) return apiErrorResponse("api/plans/[id]", error, "Request failed. Please try again.", 500);
  return Response.json({ deleted: true });
}
