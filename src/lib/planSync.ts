import { MAX_SUBCHAPTERS_PER_CHAPTER } from "@/lib/quotas";
import type { Plan, PlanDay } from "@/lib/plan-types";

export type PlanSyncDiff = {
  isLinked: boolean;
  needsSync: boolean;
  metadataChanged: boolean;
  daysToUpdate: number;
  daysToCreate: number;
  skippedAtCap: number;
  summary: string;
};

export function computePlanSyncDiff(
  plan: Plan,
  days: PlanDay[],
): PlanSyncDiff {
  const linked = plan.linked_chapter;
  if (!plan.chapter_id || !linked) {
    return {
      isLinked: false,
      needsSync: false,
      metadataChanged: false,
      daysToUpdate: 0,
      daysToCreate: 0,
      skippedAtCap: 0,
      summary: "Standalone plan.",
    };
  }

  const metadataChanged =
    plan.title.trim() !== linked.title.trim() ||
    (plan.country ?? null) !== (linked.country ?? null) ||
    (plan.start_date ?? null) !== (linked.event_date ?? null) ||
    (plan.end_date ?? null) !== (linked.end_date ?? null);

  const orderedDays = [...days].sort(
    (left, right) =>
      left.sort_order - right.sort_order || left.day_number - right.day_number,
  );
  const existingSubchapterCount =
    linked.subchapter_count ??
    orderedDays.filter((day) => Boolean(day.linked_subchapter)).length;

  let daysToUpdate = 0;
  let daysToCreate = 0;
  let skippedAtCap = 0;

  for (const [dayIndex, day] of orderedDays.entries()) {
    const expectedTitle = day.title.trim() || `Day ${day.day_number}`;
    const sub = day.linked_subchapter;
    if (sub) {
      const titleChanged = sub.title.trim() !== expectedTitle;
      const dateChanged =
        sub.event_date !== undefined &&
        (sub.event_date ?? null) !== (day.plan_date ?? null);
      const orderChanged =
        sub.sort_order !== undefined && sub.sort_order !== dayIndex;
      if (titleChanged || dateChanged || orderChanged) {
        daysToUpdate += 1;
      }
      continue;
    }
    if (existingSubchapterCount + daysToCreate < MAX_SUBCHAPTERS_PER_CHAPTER) {
      daysToCreate += 1;
    } else {
      skippedAtCap += 1;
    }
  }

  const needsSync = metadataChanged || daysToUpdate > 0 || daysToCreate > 0;
  if (!needsSync) {
    return {
      isLinked: true,
      needsSync: false,
      metadataChanged: false,
      daysToUpdate: 0,
      daysToCreate: 0,
      skippedAtCap,
      summary: skippedAtCap
        ? `Chapter is up to date (${skippedAtCap} ${skippedAtCap === 1 ? "day" : "days"} beyond the ${MAX_SUBCHAPTERS_PER_CHAPTER}-subchapter limit).`
        : "Chapter is up to date with this plan.",
    };
  }

  const parts: string[] = [];
  if (metadataChanged) parts.push("chapter details");
  if (daysToUpdate > 0) {
    parts.push(
      `${daysToUpdate} day ${daysToUpdate === 1 ? "subchapter" : "subchapters"}`,
    );
  }
  if (daysToCreate > 0) {
    parts.push(
      `${daysToCreate} new ${daysToCreate === 1 ? "subchapter" : "subchapters"}`,
    );
  }

  return {
    isLinked: true,
    needsSync: true,
    metadataChanged,
    daysToUpdate,
    daysToCreate,
    skippedAtCap,
    summary: `Sync will update ${parts.join(", ")}. Uploaded photos stay safe.`,
  };
}


export type LinkedPlanDaySummary = {
  id: string;
  day_number: number;
  title: string;
  plan_date: string | null;
  linked_subchapter_id: string | null;
  sort_order: number;
};

export function computeChapterSyncDiff(
  chapter: {
    title: string;
    country: string | null;
    event_date: string | null;
    end_date: string | null;
  },
  subchapters: Array<{
    id: string;
    title: string;
    event_date: string | null;
    sort_order: number;
  }>,
  linkedPlan: Plan | null,
  planDays: LinkedPlanDaySummary[],
): PlanSyncDiff {
  if (!linkedPlan) {
    return {
      isLinked: false,
      needsSync: false,
      metadataChanged: false,
      daysToUpdate: 0,
      daysToCreate: 0,
      skippedAtCap: 0,
      summary: "No plan linked.",
    };
  }

  const metadataChanged =
    linkedPlan.title.trim() !== chapter.title.trim() ||
    (linkedPlan.country ?? null) !== (chapter.country ?? null) ||
    (linkedPlan.start_date ?? null) !== (chapter.event_date ?? null) ||
    (linkedPlan.end_date ?? null) !== (chapter.end_date ?? null);

  const subchapterById = new Map(
    subchapters.map((subchapter) => [subchapter.id, subchapter]),
  );
  const orderedDays = [...planDays].sort(
    (left, right) =>
      left.sort_order - right.sort_order || left.day_number - right.day_number,
  );

  let daysToUpdate = 0;
  let daysToCreate = 0;
  let skippedAtCap = 0;

  for (const [dayIndex, day] of orderedDays.entries()) {
    const expectedTitle = day.title.trim() || `Day ${day.day_number}`;
    const sub = day.linked_subchapter_id
      ? subchapterById.get(day.linked_subchapter_id)
      : null;
    if (sub) {
      if (
        sub.title.trim() !== expectedTitle ||
        (sub.event_date ?? null) !== (day.plan_date ?? null) ||
        sub.sort_order !== dayIndex
      ) {
        daysToUpdate += 1;
      }
      continue;
    }
    if (subchapters.length + daysToCreate < MAX_SUBCHAPTERS_PER_CHAPTER) {
      daysToCreate += 1;
    } else {
      skippedAtCap += 1;
    }
  }

  const needsSync = metadataChanged || daysToUpdate > 0 || daysToCreate > 0;
  if (!needsSync) {
    return {
      isLinked: true,
      needsSync: false,
      metadataChanged: false,
      daysToUpdate: 0,
      daysToCreate: 0,
      skippedAtCap,
      summary: skippedAtCap
        ? `Chapter is up to date (${skippedAtCap} ${skippedAtCap === 1 ? "day" : "days"} beyond the ${MAX_SUBCHAPTERS_PER_CHAPTER}-subchapter limit).`
        : "Chapter is up to date with your plan.",
    };
  }

  const parts: string[] = [];
  if (metadataChanged) parts.push("chapter details");
  if (daysToUpdate > 0) {
    parts.push(
      `${daysToUpdate} day ${daysToUpdate === 1 ? "subchapter" : "subchapters"}`,
    );
  }
  if (daysToCreate > 0) {
    parts.push(
      `${daysToCreate} new ${daysToCreate === 1 ? "subchapter" : "subchapters"}`,
    );
  }

  return {
    isLinked: true,
    needsSync: true,
    metadataChanged,
    daysToUpdate,
    daysToCreate,
    skippedAtCap,
    summary: `Sync will update ${parts.join(", ")}. Uploaded photos stay safe.`,
  };
}
