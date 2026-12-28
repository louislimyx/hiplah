import { apiErrorResponse } from "@/lib/apiError";
import {
  getOwnedPlan,
  isUuid,
  parseLatitude,
  parseLongitude,
  parseMapUrl,
  parseOptionalText,
  parseRequiredText,
  readJson,
  STOP_SELECT,
} from "@/lib/plans";

type Context = { params: Promise<{ id: string; stopId: string }> };

export async function PATCH(request: Request, context: Context) {
  const { id, stopId } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  if (!isUuid(stopId)) {
    return Response.json({ error: "Invalid stop ID." }, { status: 400 });
  }
  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const update: {
    title?: string;
    start_time?: string | null;
    address?: string | null;
    map_url?: string | null;
    latitude?: number | null;
    longitude?: number | null;
    drive_duration?: string | null;
    notes?: string | null;
    backup_option?: string | null;
    added_by?: string | null;
    updated_at: string;
  } = { updated_at: new Date().toISOString() };
  if (input.title !== undefined) {
    const title = parseRequiredText(input.title, "Stop title");
    if ("error" in title) {
      return Response.json({ error: title.error }, { status: 400 });
    }
    update.title = title.value;
  }
  const fields = [
    [
      "start_time",
      input.startTime !== undefined ? input.startTime : input.start_time,
      "Start time",
      false,
    ],
    ["address", input.address, "Address", false],
    [
      "map_url",
      input.mapUrl !== undefined ? input.mapUrl : input.map_url,
      "Map URL",
      true,
    ],
    [
      "drive_duration",
      input.driveDuration !== undefined
        ? input.driveDuration
        : input.drive_duration,
      "Drive duration",
      false,
    ],
    ["notes", input.notes, "Notes", false],
    [
      "backup_option",
      input.backupOption !== undefined ? input.backupOption : input.backup_option,
      "Backup option",
      false,
    ],
    [
      "added_by",
      input.addedBy !== undefined ? input.addedBy : input.added_by,
      "Added by",
      false,
    ],
  ] as const;
  for (const [field, value, label, isMapUrl] of fields) {
    if (value === undefined) continue;
    const parsed = isMapUrl
      ? parseMapUrl(value)
      : parseOptionalText(value, label);
    if ("error" in parsed) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }
    update[field] = parsed.value;
  }
  if (input.latitude !== undefined || input.lat !== undefined) {
    const latitude = parseLatitude(
      input.latitude !== undefined ? input.latitude : input.lat,
      "Latitude",
    );
    if ("error" in latitude) {
      return Response.json({ error: latitude.error }, { status: 400 });
    }
    update.latitude = latitude.value;
  }
  if (input.longitude !== undefined || input.lng !== undefined) {
    const longitude = parseLongitude(
      input.longitude !== undefined ? input.longitude : input.lng,
      "Longitude",
    );
    if ("error" in longitude) {
      return Response.json({ error: longitude.error }, { status: 400 });
    }
    update.longitude = longitude.value;
  }

  const { data: stop, error } = await owned.supabase
    .from("trip_plan_stops")
    .update(update)
    .eq("id", stopId)
    .eq("plan_id", owned.plan.id)
    .select(STOP_SELECT)
    .maybeSingle();
  if (error) return apiErrorResponse("api/plans/[id]/stops/[stopId]", error, "Request failed. Please try again.", 500);
  if (!stop) {
    return Response.json({ error: "Plan stop not found." }, { status: 404 });
  }
  return Response.json({ stop });
}

export async function DELETE(_request: Request, context: Context) {
  const { id, stopId } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  if (!isUuid(stopId)) {
    return Response.json({ error: "Invalid stop ID." }, { status: 400 });
  }
  const { data: stop, error } = await owned.supabase
    .from("trip_plan_stops")
    .delete()
    .eq("id", stopId)
    .eq("plan_id", owned.plan.id)
    .select("id")
    .maybeSingle();
  if (error) return apiErrorResponse("api/plans/[id]/stops/[stopId]", error, "Request failed. Please try again.", 500);
  if (!stop) {
    return Response.json({ error: "Plan stop not found." }, { status: 404 });
  }
  return Response.json({ deleted: true });
}
