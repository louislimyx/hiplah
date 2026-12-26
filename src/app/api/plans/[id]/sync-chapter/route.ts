import { apiErrorResponse } from "@/lib/apiError";
import { fetchRowsInChunks } from "@/lib/data/chapters";
import {
  getOwnedPlan,
  getPlanContents,
  PLAN_SELECT,
  syncPlanToLinkedChapter,
} from "@/lib/plans";
import { createServiceClient } from "@/lib/supabase/service";

type Context = { params: Promise<{ id: string }> };

export async function POST(_request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;

  try {
    const sync = await syncPlanToLinkedChapter(
      owned.supabase,
      owned.user.id,
      owned.plan.id,
    );
    const contents = await getPlanContents(owned.supabase, [owned.plan.id]);
    if (contents.error) throw new Error(contents.error.message);
    const [
      { data: plan, error: planError },
      { data: linkedChapter, error: chapterError },
      { data: unlinkedChapters },
    ] =
      await Promise.all([
        owned.supabase
          .from("trip_plans")
          .select(PLAN_SELECT)
          .eq("id", owned.plan.id)
          .eq("owner_id", owned.user.id)
          .single(),
        owned.plan.chapter_id
          ? owned.supabase
              .from("chapters")
              .select(
                "id, title, share_token, country, category, event_date, end_date",
              )
              .eq("id", owned.plan.chapter_id)
              .eq("owner_id", owned.user.id)
              .maybeSingle()
          : Promise.resolve({ data: null, error: null }),
        owned.supabase
          .from("chapters")
          .select("id, title, share_token, country, category, event_date, end_date")
          .eq("owner_id", owned.user.id)
          .is("parent_chapter_id", null)
          .order("title", { ascending: true }),
      ]);
    if (planError || chapterError || !plan) {
      throw new Error(
        planError?.message ?? chapterError?.message ?? "Unable to reload plan.",
      );
    }
    const linkedIds = contents.days
      .map((day) => day.linked_subchapter_id)
      .filter((value): value is string => Boolean(value));
    const serviceSupabase = createServiceClient();
    const [
      { data: subchapters },
      { count: linkedSubchapterCount },
      { data: photos },
      { data: linkedPlans },
      { data: companionAuth },
    ] = await Promise.all([
      linkedIds.length
        ? owned.supabase
            .from("chapters")
            .select("id, title, event_date, sort_order")
            .in("id", linkedIds)
            .eq("owner_id", owned.user.id)
        : Promise.resolve({ data: [] }),
      owned.plan.chapter_id
        ? owned.supabase
            .from("chapters")
            .select("id", { count: "exact", head: true })
            .eq("parent_chapter_id", owned.plan.chapter_id)
            .eq("owner_id", owned.user.id)
        : Promise.resolve({ count: 0 }),
      linkedIds.length
        ? fetchRowsInChunks<{ chapter_id: string }>(
            linkedIds,
            (chunk, from, to) =>
              owned.supabase
                .from("photos")
                .select("chapter_id", { count: "exact" })
                .in("chapter_id", chunk)
                .order("id", { ascending: true })
                .range(from, to),
          )
        : Promise.resolve({ data: [] as { chapter_id: string }[], error: null }),
      owned.supabase
        .from("trip_plans")
        .select("chapter_id")
        .eq("owner_id", owned.user.id)
        .not("chapter_id", "is", null),
      serviceSupabase.rpc("get_trip_plan_companion_auth", {
        p_share_token: plan.share_token,
      }),
    ]);
    const unavailableIds = new Set(
      (linkedPlans ?? [])
        .map((item) => item.chapter_id)
        .filter((value): value is string => Boolean(value)),
    );
    return Response.json({
      ...sync,
      plan: {
        ...plan,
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
          ? subchapters?.find(
              (subchapter) => subchapter.id === day.linked_subchapter_id,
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
      unlinkedChapters: (unlinkedChapters ?? []).filter(
        (chapter) => !unavailableIds.has(chapter.id),
      ),
    });
  } catch (error) {
    return apiErrorResponse("api/plans/[id]/sync-chapter", error, "Unable to sync chapter.", 400);
  }
}
