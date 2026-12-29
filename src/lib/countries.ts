import { COUNTRIES, getRegionForCountry, type Region } from "@/lib/taxonomy";

export const MAX_CHAPTER_COUNTRIES = 20;

export { COUNTRIES };

export type CountryTaggedRecord = {
  countries?: string[] | null;
  country?: string | null;
};

/**
 * Normalizes a country list or legacy comma-separated country string:
 * trims whitespace, drops blanks, deduplicates case-insensitively while
 * preserving first display casing and insertion order, and caps at 20.
 */
export function normalizeCountries(
  input: string[] | string | null | undefined,
): string[] {
  if (!input) return [];
  const rawParts = Array.isArray(input)
    ? input.flatMap((entry) =>
        typeof entry === "string" ? entry.split(",") : [],
      )
    : typeof input === "string"
      ? input.split(",")
      : [];

  const seen = new Set<string>();
  const normalized: string[] = [];

  for (const part of rawParts) {
    const cleaned = part.replace(/\s+/g, " ").trim();
    if (!cleaned) continue;
    const key = cleaned.toLocaleLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(cleaned);
    if (normalized.length >= MAX_CHAPTER_COUNTRIES) break;
  }

  return normalized;
}

/**
 * Serializes a normalized countries list into the legacy `country` text column
 * (`"Kazakhstan, Kyrgyzstan"` or `null` when empty).
 */
export function serializeCountriesLegacy(countries: string[]): string | null {
  const normalized = normalizeCountries(countries);
  return normalized.length > 0 ? normalized.join(", ") : null;
}

/**
 * Reads `countries` when non-empty, otherwise falls back cleanly to splitting
 * the legacy `country` string.
 */
export function getChapterCountries(
  chapter: CountryTaggedRecord | null | undefined,
): string[] {
  if (!chapter) return [];
  if (Array.isArray(chapter.countries) && chapter.countries.length > 0) {
    const fromArray = normalizeCountries(chapter.countries);
    if (fromArray.length > 0) return fromArray;
  }
  return normalizeCountries(chapter.country);
}

/**
 * Formats an array of countries for compact display.
 * - `["Malaysia"]` -> `"Malaysia"`
 * - `["Kazakhstan", "Kyrgyzstan"]` -> `"Kazakhstan · Kyrgyzstan"`
 * - `["France", "Italy", "Switzerland", "Austria"]` with `{ maxVisible: 2, separator: ", " }`
 *   -> `"France, Italy +2"`
 */
export function formatCountriesDisplay(
  countries: string[],
  options?: { maxVisible?: number; separator?: string },
): string {
  const list = normalizeCountries(countries);
  if (list.length === 0) return "";
  const separator = options?.separator ?? " · ";
  const maxVisible = options?.maxVisible;

  if (
    typeof maxVisible === "number" &&
    maxVisible > 0 &&
    list.length > maxVisible
  ) {
    const visible = list.slice(0, maxVisible);
    const remaining = list.length - visible.length;
    return `${visible.join(separator)} +${remaining}`;
  }

  return list.join(separator);
}

/**
 * Flattens all individual countries across trips/chapters into a sorted unique
 * list for Dashboard and public profile filter dropdowns.
 */
export function extractUniqueFilterCountries(
  items: CountryTaggedRecord[],
): string[] {
  const seen = new Map<string, string>();
  for (const item of items) {
    for (const country of getChapterCountries(item)) {
      const key = country.toLocaleLowerCase();
      if (!seen.has(key)) {
        seen.set(key, country);
      }
    }
  }
  return [...seen.values()].sort((left, right) => left.localeCompare(right));
}

/**
 * Returns true if `selectedCountry` is empty or matches any country in
 * `getChapterCountries(chapter)` (case-insensitively).
 */
export function matchesCountryFilter(
  chapter: CountryTaggedRecord | null | undefined,
  selectedCountry: string | null | undefined,
): boolean {
  const target = selectedCountry?.trim().toLocaleLowerCase();
  if (!target) return true;
  return getChapterCountries(chapter).some(
    (country) => country.toLocaleLowerCase() === target,
  );
}

/**
 * Resolves the primary region for a multi-country chapter from the first
 * recognized country.
 */
export function getPrimaryRegionForCountries(countries: string[]): Region | null {
  for (const country of normalizeCountries(countries)) {
    const region = getRegionForCountry(country);
    if (region) return region;
  }
  return null;
}
