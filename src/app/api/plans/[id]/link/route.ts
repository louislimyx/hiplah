import { apiErrorResponse } from "@/lib/apiError";
import {
  getOwnedPlan,
  isUuid,
  PLAN_SELECT,
  readJson,
  syncPlanToLinkedChapter,
} from "@/lib/plans";
import { getUserQuotaUsage } from "@/lib/data/quotas";
import { MAX_CHAPTERS_PER_USER } from "@/lib/quotas";
import { getRegionForCountry } from "@/lib/taxonomy";

type Context = { params: Promise<{ id: string }> };

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }
  if (
    input.showOnChapter !== undefined &&
    typeof input.showOnChapter !== "boolean"
  ) {
    return Response.json(
      { error: "Show on chapter must be true or false." },
      { status: 400 },
    );
  }
  if (
    input.createChapter !== undefined &&
    typeof input.createChapter !== "boolean"
  ) {
    return Response.json(
      { error: "Create chapter must be true or false." },
      { status: 400 },
    );
  }

  let chapterId: string | null;
  let createdChapterId: string | null = null;
  if (input.chapterId === undefined && input.createChapter !== true) {
    chapterId = owned.plan.chapter_id;
  } else if (input.chapterId === null) {
    chapterId = null;
  } else if (input.createChapter === true) {
    if (owned.plan.chapter_id) {
      return Response.json(
        { error: "Unlink the current chapter before creating another." },
        { status: 409 },
      );
    }
    let usage;
    try {
      usage = await getUserQuotaUsage(owned.supabase);
    } catch (error) {
      return apiErrorResponse("api/plans/[id]/link", error, "Unable to load quota.", 500);
    }
    if (usage.topLevelChapterCount >= MAX_CHAPTERS_PER_USER) {
      return Response.json(
        {
          error: `You have reached the ${MAX_CHAPTERS_PER_USER}-chapter limit. Keep this plan standalone until a chapter slot is available.`,
        },
        { status: 400 },
      );
    }
    const { data: chapter, error } = await owned.supabase
      .from("chapters")
      .insert({
        owner_id: owned.user.id,
        title: owned.plan.title,
        country: owned.plan.country,
        region: getRegionForCountry(owned.plan.country),
        event_date: owned.plan.start_date,
        end_date: owned.plan.end_date,
        visibility: "shareable",
        allow_downloads: true,
        sort_order: usage.topLevelChapterCount,
      })
      .select("id")
      .single();
    if (error) return apiErrorResponse("api/plans/[id]/link", error, "Request failed. Please try again.", 500);
    chapterId = chapter.id;
    createdChapterId = chapter.id;
  } else {
    if (typeof input.chapterId !== "string" || !isUuid(input.chapterId)) {
      return Response.json({ error: "Invalid chapter ID." }, { status: 400 });
    }
    const { data: chapter, error } = await owned.supabase
      .from("chapters")
      .select("id, parent_chapter_id")
      .eq("id", input.chapterId)
      .eq("owner_id", owned.user.id)
      .maybeSingle();
    if (error) return apiErrorResponse("api/plans/[id]/link", error, "Request failed. Please try again.", 500);
    if (!chapter || chapter.parent_chapter_id) {
      return Response.json(
        { error: "You can only link a top-level chapter you own." },
        { status: 403 },
      );
    }
    const { data: linkedPlan, error: linkedError } = await owned.supabase
      .from("trip_plans")
      .select("id")
      .eq("chapter_id", chapter.id)
      .neq("id", owned.plan.id)
      .maybeSingle();
    if (linkedError) {
      return apiErrorResponse("api/plans/[id]/link", linkedError, "Request failed. Please try again.", 500);
    }
    if (linkedPlan) {
      return Response.json(
        { error: "That chapter already has a plan." },
        { status: 409 },
      );
    }
    chapterId = chapter.id;
  }

  const showOnChapter = !chapterId
    ? false
    : input.showOnChapter === undefined
      ? owned.plan.show_on_chapter
      : input.showOnChapter;
  const { data: plan, error } = await owned.supabase
    .from("trip_plans")
    .update({
      chapter_id: chapterId,
      show_on_chapter: showOnChapter,
      updated_at: new Date().toISOString(),
    })
    .eq("id", owned.plan.id)
    .eq("owner_id", owned.user.id)
    .select(PLAN_SELECT)
    .single();
  if (error) {
    if (createdChapterId) {
      await owned.supabase
        .from("chapters")
        .delete()
        .eq("id", createdChapterId)
        .eq("owner_id", owned.user.id);
    }
    return apiErrorResponse(
      "api/plans/[id]/link",
      error,
      error.code === "23505"
        ? "That chapter is already linked to another plan."
        : "Unable to link chapter.",
      error.code === "23505" ? 409 : 500,
    );
  }
  if (owned.plan.chapter_id !== chapterId) {
    const { error: clearSubchaptersError } = await owned.supabase
      .from("trip_plan_days")
      .update({
        linked_subchapter_id: null,
        updated_at: new Date().toISOString(),
      })
      .eq("plan_id", owned.plan.id);
    if (clearSubchaptersError) {
      return apiErrorResponse("api/plans/[id]/link", clearSubchaptersError, "Request failed. Please try again.", 500);
    }
  }
  if (createdChapterId) {
    try {
      await syncPlanToLinkedChapter(
        owned.supabase,
        owned.user.id,
        owned.plan.id,
      );
    } catch (syncError) {
      return apiErrorResponse("api/plans/[id]/link", syncError, "Chapter created but its day subchapters could not be synced.", 500);
    }
  }
  return Response.json({ plan });
}
