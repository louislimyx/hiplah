import { describe, expect, it } from "vitest";
import {
  extractUniqueFilterCountries,
  formatCountriesDisplay,
  getChapterCountries,
  getPrimaryRegionForCountries,
  matchesCountryFilter,
  normalizeCountries,
  serializeCountriesLegacy,
} from "@/lib/countries";
import {
  buildProgressiveGeocodeQueries,
  selectBestGeocodeCandidate,
} from "@/lib/planMaps";

describe("normalizeCountries", () => {
  it("handles null, undefined, empty string, and empty array", () => {
    expect(normalizeCountries(null)).toEqual([]);
    expect(normalizeCountries(undefined)).toEqual([]);
    expect(normalizeCountries("")).toEqual([]);
    expect(normalizeCountries("   ,  , ")).toEqual([]);
    expect(normalizeCountries([])).toEqual([]);
  });

  it("trims whitespace, splits legacy comma strings, and preserves order", () => {
    expect(normalizeCountries("  Kazakhstan ,  Kyrgyzstan , Uzbekistan ")).toEqual([
      "Kazakhstan",
      "Kyrgyzstan",
      "Uzbekistan",
    ]);
    expect(normalizeCountries(["  Japan  ", "", "South   Korea"])).toEqual([
      "Japan",
      "South Korea",
    ]);
  });

  it("deduplicates case-insensitively while preserving first display casing", () => {
    expect(
      normalizeCountries([
        "Kazakhstan",
        "kazakhstan",
        "KYRGYZSTAN",
        "Kyrgyzstan",
        "Malaysia",
      ]),
    ).toEqual(["Kazakhstan", "KYRGYZSTAN", "Malaysia"]);
  });

  it("caps results at 20 items", () => {
    const input = Array.from({ length: 25 }, (_, i) => `Country ${i + 1}`);
    const result = normalizeCountries(input);
    expect(result).toHaveLength(20);
    expect(result[0]).toBe("Country 1");
    expect(result[19]).toBe("Country 20");
  });
});

describe("getChapterCountries & serializeCountriesLegacy", () => {
  it("prefers non-empty countries array over legacy country string", () => {
    expect(
      getChapterCountries({
        countries: ["Kazakhstan", "Kyrgyzstan"],
        country: "Kazakhstan",
      }),
    ).toEqual(["Kazakhstan", "Kyrgyzstan"]);
  });

  it("falls back to splitting legacy country string when countries array is empty or absent", () => {
    expect(
      getChapterCountries({
        countries: [],
        country: "France, Italy, Switzerland",
      }),
    ).toEqual(["France", "Italy", "Switzerland"]);
    expect(getChapterCountries({ country: "Malaysia" })).toEqual(["Malaysia"]);
    expect(getChapterCountries({ country: null })).toEqual([]);
  });

  it("serializes legacy country string cleanly", () => {
    expect(serializeCountriesLegacy(["Kazakhstan", "Kyrgyzstan"])).toBe(
      "Kazakhstan, Kyrgyzstan",
    );
    expect(serializeCountriesLegacy([])).toBeNull();
  });
});

describe("formatCountriesDisplay", () => {
  it("formats 0, 1, 2, and 3 countries", () => {
    expect(formatCountriesDisplay([])).toBe("");
    expect(formatCountriesDisplay(["Malaysia"])).toBe("Malaysia");
    expect(formatCountriesDisplay(["Kazakhstan", "Kyrgyzstan"])).toBe(
      "Kazakhstan · Kyrgyzstan",
    );
    expect(
      formatCountriesDisplay(["France", "Italy", "Switzerland"], {
        separator: ", ",
      }),
    ).toBe("France, Italy, Switzerland");
  });

  it("truncates with +N when exceeding maxVisible", () => {
    expect(
      formatCountriesDisplay(["France", "Italy", "Switzerland", "Austria"], {
        maxVisible: 2,
        separator: ", ",
      }),
    ).toBe("France, Italy +2");
    expect(
      formatCountriesDisplay(["France", "Italy", "Switzerland", "Austria"], {
        maxVisible: 3,
      }),
    ).toBe("France · Italy · Switzerland +1");
    expect(
      formatCountriesDisplay(["France", "Italy"], {
        maxVisible: 2,
        separator: ", ",
      }),
    ).toBe("France, Italy");
  });
});

describe("extractUniqueFilterCountries & matchesCountryFilter", () => {
  const trips = [
    { countries: ["Kazakhstan", "Kyrgyzstan"], country: "Kazakhstan, Kyrgyzstan" },
    { countries: ["Japan"], country: "Japan" },
    { countries: [], country: "France, Italy" },
    { countries: ["kazakhstan", "Malaysia"], country: "kazakhstan, Malaysia" },
    { countries: [], country: null },
  ];

  it("flattens and sorts unique individual countries across multi-country trips", () => {
    expect(extractUniqueFilterCountries(trips)).toEqual([
      "France",
      "Italy",
      "Japan",
      "Kazakhstan",
      "Kyrgyzstan",
      "Malaysia",
    ]);
  });

  it("matches any individual country inside multi-country chapters", () => {
    expect(matchesCountryFilter(trips[0], "")).toBe(true);
    expect(matchesCountryFilter(trips[0], null)).toBe(true);
    expect(matchesCountryFilter(trips[0], "Kazakhstan")).toBe(true);
    expect(matchesCountryFilter(trips[0], "Kyrgyzstan")).toBe(true);
    expect(matchesCountryFilter(trips[0], "kyrgyzstan")).toBe(true);
    expect(matchesCountryFilter(trips[0], "Japan")).toBe(false);
    expect(matchesCountryFilter(trips[2], "Italy")).toBe(true);
    expect(matchesCountryFilter(trips[4], "Japan")).toBe(false);
  });

  it("resolves primary region from first recognized country", () => {
    expect(getPrimaryRegionForCountries(["Kazakhstan", "Kyrgyzstan"])).toBe(
      "South & Central Asia",
    );
    expect(getPrimaryRegionForCountries(["Unknown Place", "Japan"])).toBe(
      "East Asia",
    );
    expect(getPrimaryRegionForCountries([])).toBeNull();
  });
});

describe("planMaps multi-country compatibility", () => {
  it("does not append a comma-separated multi-country string as a single geocode country bias", () => {
    const queries = buildProgressiveGeocodeQueries({
      kind: "stop",
      title: "Big Almaty Lake",
      nightArea: "Almaty",
      country: "Kazakhstan, Kyrgyzstan",
    });
    expect(queries.length).toBeGreaterThan(0);
    expect(queries.some((q) => q.includes("Kazakhstan, Kyrgyzstan"))).toBe(false);
  });

  it("accepts geocode candidates matching any country in a multi-country expectedCountry", () => {
    const best = selectBestGeocodeCandidate(
      [
        { lat: 42.8746, lng: 74.5698, country: "Kyrgyzstan", osmKey: "place", type: "city" },
      ],
      { expectedCountry: "Kazakhstan, Kyrgyzstan", isBroadStay: true },
    );
    expect(best).toEqual({ lat: 42.8746, lng: 74.5698 });
  });
});
