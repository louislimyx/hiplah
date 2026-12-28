import { apiErrorResponse } from "@/lib/apiError";
import {
  getOwnedDay,
  getOwnedPlan,
  parseLatitude,
  parseLongitude,
  parseMapUrl,
  parseOptionalText,
  parseRequiredText,
  readJson,
  STOP_SELECT,
} from "@/lib/plans";

type Context = { params: Promise<{ id: string; dayId: string }> };

export async function POST(request: Request, context: Context) {
  const { id, dayId } = await context.params;
  const owned = await getOwnedPlan(id);
  if (owned.response) return owned.response;
  const found = await getOwnedDay(owned.supabase, owned.plan.id, dayId);
  if (found.response) return found.response;
  const input = await readJson(request);
  if (!input) {
    return Response.json({ error: "Invalid request body." }, { status: 400 });
  }

  const title = parseRequiredText(input.title, "Stop title");
  if ("error" in title) return Response.json({ error: title.error }, { status: 400 });
  const startTime = parseOptionalText(
    input.startTime !== undefined ? input.startTime : input.start_time,
    "Start time",
  );
  const address = parseOptionalText(input.address, "Address");
  const mapUrl = parseMapUrl(
    input.mapUrl !== undefined ? input.mapUrl : input.map_url,
  );
  const latitude = parseLatitude(
    input.latitude !== undefined ? input.latitude : input.lat,
    "Latitude",
  );
  const longitude = parseLongitude(
    input.longitude !== undefined ? input.longitude : input.lng,
    "Longitude",
  );
  const driveDuration = parseOptionalText(
    input.driveDuration !== undefined
      ? input.driveDuration
      : input.drive_duration,
    "Drive duration",
  );
  const notes = parseOptionalText(input.notes, "Notes");
  const backupOption = parseOptionalText(
    input.backupOption !== undefined ? input.backupOption : input.backup_option,
    "Backup option",
  );
  const addedBy = parseOptionalText(
    input.addedBy !== undefined ? input.addedBy : input.added_by,
    "Added by",
  );
  for (const parsed of [
    startTime,
    address,
    mapUrl,
    latitude,
    longitude,
    driveDuration,
    notes,
    backupOption,
    addedBy,
  ] as const) {
    if ("error" in parsed) {
      return Response.json({ error: parsed.error }, { status: 400 });
    }
  }
  if (
    "error" in startTime ||
    "error" in address ||
    "error" in mapUrl ||
    "error" in latitude ||
    "error" in longitude ||
    "error" in driveDuration ||
    "error" in notes ||
    "error" in backupOption ||
    "error" in addedBy
  ) {
    return Response.json({ error: "Invalid stop details." }, { status: 400 });
  }
  const { data: lastStops, error: orderError } = await owned.supabase
    .from("trip_plan_stops")
    .select("sort_order")
    .eq("day_id", found.day.id)
    .eq("plan_id", owned.plan.id)
    .order("sort_order", { ascending: false })
    .limit(1);
  if (orderError) {
    return apiErrorResponse("api/plans/[id]/days/[dayId]/stops", orderError, "Request failed. Please try again.", 500);
  }

  const { data: stop, error } = await owned.supabase
    .from("trip_plan_stops")
    .insert({
      plan_id: owned.plan.id,
      day_id: found.day.id,
      title: title.value,
      start_time: startTime.value ?? null,
      address: address.value ?? null,
      map_url: mapUrl.value ?? null,
      latitude: latitude.value ?? null,
      longitude: longitude.value ?? null,
      drive_duration: driveDuration.value ?? null,
      notes: notes.value ?? null,
      backup_option: backupOption.value ?? null,
      added_by: addedBy.value ?? null,
      sort_order: (lastStops?.[0]?.sort_order ?? -1) + 1,
    })
    .select(STOP_SELECT)
    .single();
  if (error) return apiErrorResponse("api/plans/[id]/days/[dayId]/stops", error, "Request failed. Please try again.", 500);
  return Response.json({ stop }, { status: 201 });
}
