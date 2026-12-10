const singleDateFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

const dayFormatter = new Intl.DateTimeFormat("en", {
  day: "numeric",
  timeZone: "UTC",
});

const monthFormatter = new Intl.DateTimeFormat("en", {
  month: "short",
  timeZone: "UTC",
});

export function getLocalTodayDateString() {
  const today = new Date();
  return [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0"),
  ].join("-");
}

export function formatDateRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  fallback = "Undated",
) {
  const start = parseDate(startDate);
  if (!start) return fallback;

  const end = parseDate(endDate);
  if (!end || start.valueOf() === end.valueOf()) {
    return singleDateFormatter.format(start);
  }

  const startDay = dayFormatter.format(start);
  const endDay = dayFormatter.format(end);
  const startMonth = monthFormatter.format(start);
  const endMonth = monthFormatter.format(end);
  const startYear = start.getUTCFullYear();
  const endYear = end.getUTCFullYear();

  if (startYear !== endYear) {
    return `${startDay} ${startMonth} ${startYear} - ${endDay} ${endMonth} ${endYear}`;
  }
  if (startMonth !== endMonth) {
    return `${startDay} ${startMonth} - ${endDay} ${endMonth} ${endYear}`;
  }
  return `${startDay} - ${endDay} ${endMonth} ${endYear}`;
}

export function isValidDateString(value: string | null | undefined) {
  return Boolean(
    value &&
      /^\d{4}-\d{2}-\d{2}$/.test(value) &&
      parseDate(value)?.toISOString().startsWith(value),
  );
}

export function normalizeDateRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
) {
  const start = startDate?.trim() || null;
  const end = endDate?.trim() || null;
  if (start && !isValidDateString(start)) {
    return { start, end, error: "Enter a valid start date in YYYY-MM-DD format." };
  }
  if (end && !isValidDateString(end)) {
    return { start, end, error: "Enter a valid end date in YYYY-MM-DD format." };
  }
  if (end && !start) {
    return { start, end, error: "Choose a start date before an end date." };
  }
  if (start && end && end < start) {
    return { start, end, error: "End date cannot be earlier than the start date." };
  }
  return { start, end: start && end && start !== end ? end : null, error: null };
}

export function normalizeCreationDateRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
) {
  const fallback = getLocalTodayDateString();
  const start = startDate?.trim() || fallback;
  const end = endDate?.trim() || start;
  const normalized = normalizeDateRange(start, end);
  return {
    start: normalized.start,
    end: normalized.error ? normalized.end : end,
    error: normalized.error,
  };
}

function parseDate(value: string | null | undefined) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.valueOf()) ? null : date;
}
