import { apiErrorResponse } from "@/lib/apiError";
import { companionUnauthorized, resolveCompanionAccess } from "@/lib/planCompanionServer";
import {
  isUuid,
  parseMapUrl,
  parseOptionalText,
  parseRequiredText,
  readJson,
} from "@/lib/plans";

type Context = { params: Promise<{ planToken: string; stopId: string }> };
type StopValues = {
  p_start_time: string | null;
  p_title: string;
  p_address: string | null;
  p_map_url: string | null;
  p_drive_duration: string | null;
  p_notes: string | null;
  p_backup_option: string | null;
};

export async function PATCH(request: Request, context: Context) {
  const accessResult = await authorize(context);
  if (accessResult.response) return accessResult.response;
  const input = await readJson(request);
  if (!input) return Response.json({ error: "Invalid request body." }, { status: 400 });
  const values = parseStopInput(input);
  if ("error" in values) return Response.json({ error: values.error }, { status: 400 });
  const { data: stop, error } = await accessResult.access.serviceSupabase.rpc(
    "companion_update_trip_plan_stop",
    {
      p_plan_id: accessResult.access.plan.id,
      p_stop_id: accessResult.stopId,
      ...values,
      p_allow_owner: accessResult.access.isOwner,
    },
  );
  if (error) return apiErrorResponse("api/plan-share/[planToken]/stops/[stopId]", error, "Request failed. Please try again.", 400);
  return Response.json({ stop });
}

export async function DELETE(_request: Request, context: Context) {
  const accessResult = await authorize(context);
  if (accessResult.response) return accessResult.response;
  const { data: deleted, error } =
    await accessResult.access.serviceSupabase.rpc(
      "companion_delete_trip_plan_stop",
      {
        p_plan_id: accessResult.access.plan.id,
        p_stop_id: accessResult.stopId,
        p_allow_owner: accessResult.access.isOwner,
      },
    );
  if (error) return apiErrorResponse("api/plan-share/[planToken]/stops/[stopId]", error, "Request failed. Please try again.", 400);
  if (!deleted) return Response.json({ error: "Plan stop not found." }, { status: 404 });
  return Response.json({ deleted: true });
}

async function authorize(context: Context) {
  const { planToken, stopId } = await context.params;
  const access = await resolveCompanionAccess(planToken);
  if (!access.plan) {
    return {
      response: Response.json(
        { error: "This plan link is not active." },
        { status: 404 },
      ),
    } as const;
  }
  if (!access.isOwner && !access.session) {
    return { response: companionUnauthorized(access.plan) } as const;
  }
  if (!isUuid(stopId)) {
    return {
      response: Response.json({ error: "Invalid stop ID." }, { status: 400 }),
    } as const;
  }
  return {
    access: { ...access, plan: access.plan },
    stopId,
    response: null,
  } as const;
}

function parseStopInput(
  input: Record<string, unknown>,
): StopValues | { error: string } {
  const title = parseRequiredText(input.title, "Stop title");
  if ("error" in title) return { error: title.error ?? "Stop title is required." };
  const startTime = parseOptionalText(input.startTime ?? input.start_time, "Start time");
  const address = parseOptionalText(input.address, "Address");
  const mapUrl = parseMapUrl(input.mapUrl ?? input.map_url);
  const driveDuration = parseOptionalText(
    input.driveDuration ?? input.drive_duration,
    "Drive duration",
  );
  const notes = parseOptionalText(input.notes, "Notes");
  const backup = parseOptionalText(
    input.backupOption ?? input.backup_option,
    "Backup option",
  );
  if ("error" in startTime) return { error: startTime.error ?? "Invalid start time." };
  if ("error" in address) return { error: address.error ?? "Invalid address." };
  if ("error" in mapUrl) return { error: mapUrl.error ?? "Invalid map URL." };
  if ("error" in driveDuration) return { error: driveDuration.error ?? "Invalid drive duration." };
  if ("error" in notes) return { error: notes.error ?? "Invalid notes." };
  if ("error" in backup) return { error: backup.error ?? "Invalid backup option." };
  return {
    p_start_time: startTime.value ?? null,
    p_title: title.value,
    p_address: address.value ?? null,
    p_map_url: mapUrl.value ?? null,
    p_drive_duration: driveDuration.value ?? null,
    p_notes: notes.value ?? null,
    p_backup_option: backup.value ?? null,
  };
}
