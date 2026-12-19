import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";
import { isRecord, isUuid, parseRequiredText, readJson } from "@/lib/plans";
import { normalizeCurrencyCode } from "@/lib/financeMath";
import {
  fxRatesToJson,
  getOwnedTracker,
  loadTrackerDetail,
  parseFxRatesMap,
  resolveTrackerLinks,
  TRACKER_SELECT,
} from "@/lib/finance";

type Context = { params: Promise<{ id: string }> };

const MAX_TRACKER_MEMBERS = 30;

export async function GET(_request: Request, context: Context) {
  const { id } = await context.params;
  const auth = await getOwnedTracker(id);
  if (auth.response) return auth.response;

  try {
    const detail = await loadTrackerDetail(
      auth.supabase,
      auth.user.id,
      auth.tracker,
    );
    return Response.json(detail);
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to load expense tracker.",
      },
      { status: 500 },
    );
  }
}

export async function PATCH(request: Request, context: Context) {
  const { id } = await context.params;
  const auth = await getOwnedTracker(id);
  if (auth.response) return auth.response;

  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const updates: {
    title?: string;
    base_currency?: string;
    fx_rates?: ReturnType<typeof fxRatesToJson>;
    plan_id?: string | null;
    chapter_id?: string | null;
    updated_at: string;
  } = {
    updated_at: new Date().toISOString(),
  };

  if (input.title !== undefined) {
    const title = parseRequiredText(input.title, "Title");
    if ("error" in title) {
      return Response.json({ error: title.error }, { status: 400 });
    }
    if (title.value.length > MAX_CHAPTER_TITLE_LENGTH) {
      return Response.json(
        {
          error: `Title must be ${MAX_CHAPTER_TITLE_LENGTH} characters or fewer.`,
        },
        { status: 400 },
      );
    }
    updates.title = title.value;
  }

  if (input.base_currency !== undefined || input.baseCurrency !== undefined) {
    const code = normalizeCurrencyCode(
      input.base_currency ?? input.baseCurrency,
    );
    if (!code) {
      return Response.json(
        { error: "Select a valid base currency." },
        { status: 400 },
      );
    }
    updates.base_currency = code;
  }

  if (input.fx_rates !== undefined || input.fxRates !== undefined) {
    const rawFx = input.fx_rates !== undefined ? input.fx_rates : input.fxRates;
    if (!isRecord(rawFx)) {
      return Response.json(
        { error: "FX rates must be a currency-to-rate map." },
        { status: 400 },
      );
    }
    updates.fx_rates = fxRatesToJson(parseFxRatesMap(rawFx));
  }

  const hasPlanUpdate =
    input.plan_id !== undefined || input.planId !== undefined;
  const hasChapterUpdate =
    input.chapter_id !== undefined || input.chapterId !== undefined;

  if (hasPlanUpdate || hasChapterUpdate) {
    const rawPlanId =
      input.planId !== undefined ? input.planId : input.plan_id;
    const rawChapterId =
      input.chapterId !== undefined ? input.chapterId : input.chapter_id;

    const links = await resolveTrackerLinks({
      supabase: auth.supabase,
      userId: auth.user.id,
      planId: hasPlanUpdate
        ? rawPlanId === null || rawPlanId === ""
          ? null
          : String(rawPlanId)
        : undefined,
      chapterId: hasChapterUpdate
        ? rawChapterId === null || rawChapterId === ""
          ? null
          : String(rawChapterId)
        : undefined,
      excludeTrackerId: auth.tracker.id,
    });
    if ("error" in links) {
      return Response.json({ error: links.error }, { status: links.status });
    }
    if (hasPlanUpdate || links.planId !== null) {
      updates.plan_id = hasPlanUpdate ? links.planId : (links.planId ?? auth.tracker.plan_id);
    }
    if (hasChapterUpdate || links.chapterId !== null) {
      updates.chapter_id = hasChapterUpdate
        ? links.chapterId
        : (links.chapterId ?? auth.tracker.chapter_id);
    }
  }

  // Handle member operations if provided
  if (input.members !== undefined) {
    if (!Array.isArray(input.members)) {
      return Response.json(
        { error: "Members must be an array." },
        { status: 400 },
      );
    }
    const sanitizedMembers: Array<{ id?: string; name: string }> = [];
    const seenNames = new Set<string>();
    for (const item of input.members) {
      if (!isRecord(item) || typeof item.name !== "string") continue;
      const trimmed = item.name.trim().slice(0, 50);
      if (!trimmed) continue;
      const key = trimmed.toLocaleLowerCase();
      if (seenNames.has(key)) {
        return Response.json(
          { error: `Duplicate member name "${trimmed}".` },
          { status: 400 },
        );
      }
      seenNames.add(key);
      const memberId =
        typeof item.id === "string" && isUuid(item.id) ? item.id : undefined;
      sanitizedMembers.push({ id: memberId, name: trimmed });
    }
    if (sanitizedMembers.length === 0) {
      return Response.json(
        { error: "An expense tracker must have at least one member." },
        { status: 400 },
      );
    }
    if (sanitizedMembers.length > MAX_TRACKER_MEMBERS) {
      return Response.json(
        { error: `A tracker can have at most ${MAX_TRACKER_MEMBERS} members.` },
        { status: 400 },
      );
    }

    const { data: existingMembers, error: existingError } = await auth.supabase
      .from("expense_tracker_members")
      .select("id, name")
      .eq("tracker_id", auth.tracker.id);
    if (existingError) {
      return Response.json({ error: existingError.message }, { status: 500 });
    }

    const existingMap = new Map(
      (existingMembers ?? []).map((m) => [m.id, m]),
    );
    const keepIds = new Set(
      sanitizedMembers
        .map((m) => m.id)
        .filter((mid): mid is string => Boolean(mid && existingMap.has(mid))),
    );
    const toRemove = (existingMembers ?? []).filter((m) => !keepIds.has(m.id));

    if (toRemove.length > 0) {
      const removeIds = toRemove.map((m) => m.id);
      const [{ data: paidRefs }, { data: splitRefs }] = await Promise.all([
        auth.supabase
          .from("expense_entries")
          .select("paid_by_member_id")
          .eq("tracker_id", auth.tracker.id)
          .in("paid_by_member_id", removeIds)
          .limit(1),
        auth.supabase
          .from("expense_entry_splits")
          .select("member_id")
          .in("member_id", removeIds)
          .limit(1),
      ]);
      const referencedId =
        paidRefs?.[0]?.paid_by_member_id ?? splitRefs?.[0]?.member_id;
      if (referencedId) {
        const refName = existingMap.get(referencedId)?.name ?? "This member";
        return Response.json(
          {
            error: `Cannot remove "${refName}" because they appear in an existing expense or settlement. Edit or delete those entries first.`,
          },
          { status: 409 },
        );
      }

      const { error: deleteMembersError } = await auth.supabase
        .from("expense_tracker_members")
        .delete()
        .eq("tracker_id", auth.tracker.id)
        .in("id", removeIds);
      if (deleteMembersError) {
        return Response.json(
          { error: deleteMembersError.message },
          { status: 500 },
        );
      }
    }

    for (let index = 0; index < sanitizedMembers.length; index += 1) {
      const item = sanitizedMembers[index];
      if (item.id && existingMap.has(item.id)) {
        const { error: updateMemberError } = await auth.supabase
          .from("expense_tracker_members")
          .update({ name: item.name, sort_order: index })
          .eq("id", item.id)
          .eq("tracker_id", auth.tracker.id);
        if (updateMemberError) {
          return Response.json(
            { error: updateMemberError.message },
            { status: 500 },
          );
        }
      } else {
        const { error: insertMemberError } = await auth.supabase
          .from("expense_tracker_members")
          .insert({
            tracker_id: auth.tracker.id,
            name: item.name,
            sort_order: index,
          });
        if (insertMemberError) {
          return Response.json(
            { error: insertMemberError.message },
            { status: 500 },
          );
        }
      }
    }
  }

  const { data: updatedTracker, error: updateError } = await auth.supabase
    .from("expense_trackers")
    .update(updates)
    .eq("id", auth.tracker.id)
    .eq("owner_id", auth.user.id)
    .select(TRACKER_SELECT)
    .single();

  if (updateError) {
    const status = updateError.code === "23505" ? 409 : 500;
    return Response.json({ error: updateError.message }, { status });
  }

  try {
    const detail = await loadTrackerDetail(auth.supabase, auth.user.id, {
      ...updatedTracker,
      fx_rates: parseFxRatesMap(updatedTracker.fx_rates),
    });
    return Response.json(detail);
  } catch (error) {
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Unable to reload expense tracker.",
      },
      { status: 500 },
    );
  }
}

export async function DELETE(_request: Request, context: Context) {
  const { id } = await context.params;
  const auth = await getOwnedTracker(id);
  if (auth.response) return auth.response;

  const { error } = await auth.supabase
    .from("expense_trackers")
    .delete()
    .eq("id", auth.tracker.id)
    .eq("owner_id", auth.user.id);

  if (error) {
    return Response.json({ error: error.message }, { status: 500 });
  }

  return Response.json({ deleted: true, id: auth.tracker.id });
}
