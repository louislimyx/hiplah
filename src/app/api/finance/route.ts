import { apiErrorResponse } from "@/lib/apiError";
import { createClient } from "@/lib/supabase/server";
import { MAX_CHAPTER_TITLE_LENGTH } from "@/lib/quotas";
import { parseRequiredText, readJson } from "@/lib/plans";
import { normalizeCurrencyCode } from "@/lib/financeMath";
import {
  createTrackerShareToken,
  listOwnedTrackerSummaries,
  MEMBER_SELECT,
  parseFxRatesMap,
  resolveTrackerLinks,
  TRACKER_SELECT,
} from "@/lib/finance";

const MAX_TRACKER_MEMBERS = 30;

export async function GET() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  try {
    const trackers = await listOwnedTrackerSummaries(supabase, user.id);
    return Response.json({ trackers });
  } catch (error) {
    return apiErrorResponse("api/finance", error, "Unable to load expense trackers.", 500);
  }
}

export async function POST(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return Response.json({ error: "Unauthorized." }, { status: 401 });
  }

  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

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

  const baseCurrency =
    normalizeCurrencyCode(input.base_currency ?? input.baseCurrency ?? "USD");
  if (!baseCurrency) {
    return Response.json(
      { error: "Select a valid base currency." },
      { status: 400 },
    );
  }

  const rawMembers = Array.isArray(input.memberNames) ? input.memberNames : [];
  const memberNames: string[] = [];
  const seenNames = new Set<string>();
  for (const raw of rawMembers) {
    if (typeof raw !== "string") continue;
    const trimmed = raw.trim().slice(0, 50);
    if (!trimmed) continue;
    const key = trimmed.toLocaleLowerCase();
    if (seenNames.has(key)) continue;
    seenNames.add(key);
    memberNames.push(trimmed);
  }
  if (memberNames.length === 0) {
    return Response.json(
      { error: "Add at least one member to this expense tracker." },
      { status: 400 },
    );
  }
  if (memberNames.length > MAX_TRACKER_MEMBERS) {
    return Response.json(
      { error: `A tracker can have at most ${MAX_TRACKER_MEMBERS} members.` },
      { status: 400 },
    );
  }

  const rawPlanId =
    input.planId !== undefined ? input.planId : input.plan_id;
  const rawChapterId =
    input.chapterId !== undefined ? input.chapterId : input.chapter_id;

  const links = await resolveTrackerLinks({
    supabase,
    userId: user.id,
    planId:
      rawPlanId === undefined
        ? undefined
        : rawPlanId === null || rawPlanId === ""
          ? null
          : String(rawPlanId),
    chapterId:
      rawChapterId === undefined
        ? undefined
        : rawChapterId === null || rawChapterId === ""
          ? null
          : String(rawChapterId),
  });
  if ("error" in links) {
    return Response.json({ error: links.error }, { status: links.status });
  }

  const { data: tracker, error: insertError } = await supabase
    .from("expense_trackers")
    .insert({
      owner_id: user.id,
      title: title.value,
      base_currency: baseCurrency,
      fx_rates: {},
      plan_id: links.planId,
      chapter_id: links.chapterId,
      share_token: createTrackerShareToken(),
      companion_enabled: false,
    })
    .select(TRACKER_SELECT)
    .single();

  if (insertError) {
    const status = insertError.code === "23505" ? 409 : 500;
    return apiErrorResponse("api/finance", insertError, "Request failed. Please try again.", status);
  }

  const { data: members, error: membersError } = await supabase
    .from("expense_tracker_members")
    .insert(
      memberNames.map((name, index) => ({
        tracker_id: tracker.id,
        name,
        sort_order: index,
      })),
    )
    .select(MEMBER_SELECT)
    .order("sort_order", { ascending: true });

  if (membersError) {
    await supabase
      .from("expense_trackers")
      .delete()
      .eq("id", tracker.id)
      .eq("owner_id", user.id);
    return apiErrorResponse("api/finance", membersError, "Request failed. Please try again.", 500);
  }

  return Response.json(
    {
      tracker: {
        ...tracker,
        fx_rates: parseFxRatesMap(tracker.fx_rates),
      },
      members: members ?? [],
    },
    { status: 201 },
  );
}
