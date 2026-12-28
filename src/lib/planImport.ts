import { jsonrepair } from "jsonrepair";
import { COUNTRIES } from "@/lib/taxonomy";
import { extractCoordsFromMapsUrl, isValidCoords, roundCoord } from "@/lib/planMaps";

export type NormalizedPlanImport = {
  title: string;
  country: string | null;
  start_date: string | null;
  end_date: string | null;
  days: Array<{
    day_number: number;
    plan_date: string | null;
    title: string;
    summary: string | null;
    night_area: string | null;
    stay_name: string | null;
    stay_map_url: string | null;
    stay_latitude: number | null;
    stay_longitude: number | null;
    transports: string[];
    stops: Array<{
      start_time: string | null;
      title: string;
      address: string | null;
      map_url: string | null;
      latitude: number | null;
      longitude: number | null;
      drive_duration: string | null;
      notes: string | null;
      backup_option: string | null;
    }>;
  }>;
};

export type PlanImportParseResult =
  | {
      ok: true;
      data: NormalizedPlanImport;
      stats: { dayCount: number; stopCount: number; stayCount: number };
      warnings: string[];
    }
  | { ok: false; error: string };

type PromptOptions = {
  destinationOrOccasion?: string;
  datesOrDays?: string;
  groupAndStyle?: string;
};

const EXAMPLE_STRUCTURE = `{
  "title": "Short plan title",
  "country": "Country name or empty string",
  "start_date": "YYYY-MM-DD or null",
  "end_date": "YYYY-MM-DD or null",
  "days": [
    {
      "day_number": 1,
      "plan_date": "YYYY-MM-DD or null",
      "title": "Short day theme",
      "summary": "1-2 sentence overview",
      "night_area": "Neighborhood or town for the night",
      "stay_name": "Hotel or stay name (or empty string)",
      "stay_map_url": "",
      "stay_lat": null,
      "stay_lng": null,
      "transports": ["Flight SQ215", "Car Rental"],
      "stops": [
        {
          "start_time": "09:00",
          "title": "Stop name",
          "address": "Clear place name and street/city for Google Maps",
          "map_url": "",
          "lat": null,
          "lng": null,
          "drive_duration": "35 min drive",
          "notes": "Useful tip, booking detail, or ticket note",
          "backup_option": "Indoor or rainy-day alternative"
        }
      ]
    }
  ]
}`;

const PROMPT_RULES = `Return ONLY a single valid json code block matching this exact structure:
\`\`\`json
${EXAMPLE_STRUCTURE}
\`\`\`

Rules:
- This can be a trip, celebration, family event, wedding, weekend, or any planned occasion.
- Leave map_url and stay_map_url empty so hiplah builds verified Google Maps links automatically.
- Always provide accurate decimal lat/lng (and stay_lat/stay_lng for hotels/stays). If you do not know the exact building coordinates, provide the town, park entrance, or neighborhood coordinates instead of null.
- Give a clear searchable address for every stop so hiplah can generate a working Maps link.
- Use 24-hour HH:MM times, YYYY-MM-DD dates, or null when dates are flexible.
- Use plain hyphens, not em dashes.
- Keep transports to short labels, with at most 10 per day.
- Include at least 1 day and no more than 31 days.
- Keep useful details concise. Do not include explanations outside the JSON block.`;

export function buildConvertChatPrompt() {
  return `Use the plan and details we have already discussed in this conversation. Convert them into a clean hiplah Plan.

${PROMPT_RULES}`;
}

export function buildFromScratchPrompt(options: PromptOptions = {}) {
  const details = [
    options.destinationOrOccasion?.trim()
      ? `Destination or occasion: ${options.destinationOrOccasion.trim()}`
      : "",
    options.datesOrDays?.trim()
      ? `Dates or length: ${options.datesOrDays.trim()}`
      : "",
    options.groupAndStyle?.trim()
      ? `Group and pace: ${options.groupAndStyle.trim()}`
      : "",
  ].filter(Boolean);

  return `Create a practical, well-paced hiplah Plan${details.length ? " using these notes" : ""}:
${details.length ? details.map((detail) => `- ${detail}`).join("\n") : "- Ask for useful details only if the plan would be unclear, otherwise make reasonable choices."}

${PROMPT_RULES}`;
}

export function parsePlanImportText(rawText: string): PlanImportParseResult {
  if (typeof rawText !== "string" || !rawText.trim()) {
    return { ok: false, error: "Paste the AI JSON reply first." };
  }
  if (rawText.length > 250_000) {
    return {
      ok: false,
      error: "This reply is too large. Keep the import under 250,000 characters.",
    };
  }

  const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const firstBrace = rawText.indexOf("{");
  const lastBrace = rawText.lastIndexOf("}");
  const candidate = fenced?.[1] ??
    (firstBrace >= 0 && lastBrace >= firstBrace
      ? rawText.slice(firstBrace, lastBrace + 1)
      : rawText);

  try {
    return normalizePlanImportValue(JSON.parse(jsonrepair(candidate)));
  } catch {
    return {
      ok: false,
      error:
        "Could not find a valid itinerary JSON block. Ask your AI to return only the JSON code block and try again.",
    };
  }
}

export function normalizePlanImportValue(value: unknown): PlanImportParseResult {
  if (!isRecord(value)) {
    return { ok: false, error: "The AI reply must be a JSON object." };
  }
  const warnings: string[] = [];
  if (!Array.isArray(value.days)) {
    return { ok: false, error: "The JSON must include a days list." };
  }
  if (value.days.length > 31) {
    warnings.push(`Only the first 31 of ${value.days.length} days were imported.`);
  }

  let totalStops = 0;
  let truncatedStops = 0;
  let skippedStops = 0;
  const days: NormalizedPlanImport["days"] = [];
  for (const [index, rawDay] of value.days.slice(0, 31).entries()) {
    if (!isRecord(rawDay)) continue;
    const dayStops = Array.isArray(rawDay.stops) ? rawDay.stops : [];
    const stops: NormalizedPlanImport["days"][number]["stops"] = [];
    for (const rawStop of dayStops) {
      if (totalStops >= 200) {
        truncatedStops += 1;
        continue;
      }
      if (!isRecord(rawStop)) {
        skippedStops += 1;
        continue;
      }
      const title = text(rawStop.title, 160);
      if (!title) {
        skippedStops += 1;
        continue;
      }
      if (stops.length >= 40) {
        truncatedStops += 1;
        continue;
      }
      const mapUrl = safeUrl(rawStop.map_url, warnings, "A stop map link");
      const stopCoords = normalizeCoords(
        rawStop.latitude ?? rawStop.lat,
        rawStop.longitude ?? rawStop.lng,
        mapUrl,
      );
      stops.push({
        start_time: normalizeTime(rawStop.start_time),
        title,
        address: nullableText(rawStop.address, 300),
        map_url: mapUrl,
        latitude: stopCoords?.lat ?? null,
        longitude: stopCoords?.lng ?? null,
        drive_duration: nullableText(rawStop.drive_duration, 120),
        notes: nullableText(rawStop.notes, 2000),
        backup_option: nullableText(rawStop.backup_option, 1000),
      });
      totalStops += 1;
    }

    const transports = normalizeTransports(rawDay.transports);
    if (transports.changed) {
      warnings.push(`Day ${index + 1} transport details were cleaned up.`);
    }
    const stayMapUrl = safeUrl(rawDay.stay_map_url, warnings, "A stay map link");
    const stayCoords = normalizeCoords(
      rawDay.stay_latitude ?? rawDay.stay_lat ?? rawDay.lat,
      rawDay.stay_longitude ?? rawDay.stay_lng ?? rawDay.lng,
      stayMapUrl,
    );
    days.push({
      day_number: index + 1,
      plan_date: validDate(rawDay.plan_date),
      title: text(rawDay.title, 100) || `Day ${index + 1}`,
      summary: nullableText(rawDay.summary, 2000),
      night_area: nullableText(rawDay.night_area, 160),
      stay_name: nullableText(rawDay.stay_name, 160),
      stay_map_url: stayMapUrl,
      stay_latitude: stayCoords?.lat ?? null,
      stay_longitude: stayCoords?.lng ?? null,
      transports: transports.value,
      stops,
    });
  }
  if (days.length === 0) {
    return { ok: false, error: "The reply must include at least one valid day." };
  }
  if (truncatedStops > 0) {
    warnings.push(
      `${truncatedStops} extra ${truncatedStops === 1 ? "stop was" : "stops were"} left out by the import limits.`,
    );
  }
  if (skippedStops > 0) {
    warnings.push(
      `${skippedStops} empty ${skippedStops === 1 ? "stop was" : "stops were"} skipped.`,
    );
  }

  const validDayDates = days
    .map((day) => day.plan_date)
    .filter((date): date is string => Boolean(date))
    .sort();
  const startDate = validDate(value.start_date) ?? validDayDates[0] ?? null;
  let endDate =
    validDate(value.end_date) ?? validDayDates.at(-1) ?? startDate;
  if (startDate && endDate && endDate < startDate) {
    endDate = startDate;
    warnings.push("The plan end date was moved to match the valid start date.");
  }
  if (startDate && validDate(value.start_date) !== startDate) {
    warnings.push("The plan start date was inferred from the imported days.");
  }
  if (endDate && validDate(value.end_date) !== endDate) {
    warnings.push("The plan end date was inferred from the imported days.");
  }

  const country = normalizeCountry(value.country);
  if (text(value.country, 120) && !country) {
    warnings.push("The imported country did not match hiplah's country list.");
  }
  const title = text(value.title, 120) || "Imported Plan";
  const data = {
    title,
    country,
    start_date: startDate,
    end_date: endDate,
    days,
  };
  return {
    ok: true,
    data,
    stats: {
      dayCount: days.length,
      stopCount: days.reduce((sum, day) => sum + day.stops.length, 0),
      stayCount: days.filter((day) => day.stay_name).length,
    },
    warnings: [...new Set(warnings)],
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

function nullableText(value: unknown, max: number) {
  return text(value, max) || null;
}

function validDate(value: unknown) {
  const candidate = text(value, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return null;
  const date = new Date(`${candidate}T00:00:00Z`);
  return Number.isFinite(date.valueOf()) &&
    date.toISOString().slice(0, 10) === candidate
    ? candidate
    : null;
}

function safeUrl(
  value: unknown,
  warnings: string[],
  label: string,
) {
  const candidate = text(value, 1000);
  if (!candidate) return null;
  try {
    const url = new URL(candidate);
    if (url.protocol === "http:" || url.protocol === "https:") return candidate;
  } catch {
    // The warning below covers invalid and unsafe URL values.
  }
  warnings.push(`${label} was removed because it was not a safe web URL.`);
  return null;
}

function normalizeCountry(value: unknown) {
  const candidate = text(value, 120).toLocaleLowerCase();
  if (!candidate) return null;
  return COUNTRIES.find(
    (country) => country.name.toLocaleLowerCase() === candidate,
  )?.name ?? null;
}

function normalizeTransports(value: unknown) {
  const raw = Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string")
    : typeof value === "string"
      ? value.split(/[,;]/)
      : [];
  const seen = new Set<string>();
  const normalized = raw
    .map((item) => item.trim().slice(0, 80))
    .filter((item) => {
      const key = item.toLocaleLowerCase();
      if (!item || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  return {
    value: normalized.slice(0, 10),
    changed:
      !Array.isArray(value) ||
      normalized.length !== raw.length ||
      normalized.length > 10,
  };
}

function normalizeTime(value: unknown) {
  const candidate = text(value, 20).replace(/\./g, ":");
  const twelveHour = candidate.match(/^(\d{1,2}):(\d{2})\s*(am|pm)$/i);
  if (twelveHour) {
    let hour = Number(twelveHour[1]);
    const minute = Number(twelveHour[2]);
    if (hour < 1 || hour > 12 || minute > 59) return null;
    if (twelveHour[3].toLowerCase() === "pm" && hour !== 12) hour += 12;
    if (twelveHour[3].toLowerCase() === "am" && hour === 12) hour = 0;
    return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
  }
  const twentyFourHour = candidate.match(/^(\d{1,2}):(\d{2})$/);
  if (twentyFourHour) {
    const hour = Number(twentyFourHour[1]);
    const minute = Number(twentyFourHour[2]);
    if (hour <= 23 && minute <= 59) {
      return `${String(hour).padStart(2, "0")}:${twentyFourHour[2]}`;
    }
  }
  return /^[\w\s-]{1,20}$/.test(candidate) ? candidate || null : null;
}

function normalizeCoords(
  rawLat: unknown,
  rawLng: unknown,
  fallbackUrl: string | null,
): { lat: number; lng: number } | null {
  const lat =
    typeof rawLat === "number"
      ? rawLat
      : typeof rawLat === "string" && rawLat.trim()
        ? Number(rawLat.trim())
        : Number.NaN;
  const lng =
    typeof rawLng === "number"
      ? rawLng
      : typeof rawLng === "string" && rawLng.trim()
        ? Number(rawLng.trim())
        : Number.NaN;
  if (isValidCoords(lat, lng)) {
    return { lat: roundCoord(lat), lng: roundCoord(lng) };
  }
  return extractCoordsFromMapsUrl(fallbackUrl);
}
