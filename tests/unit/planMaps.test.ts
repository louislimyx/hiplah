import { describe, expect, it } from "vitest";
import {
  buildGeodesicSegment,
  buildGoogleMapsDirectionsUrl,
  buildGoogleMapsPlaceUrl,
  buildOverviewStayPoints,
  buildProgressiveGeocodeQueries,
  collectDayMissingStopTargets,
  collectMissingPinTargets,
  collectOverviewMissingStayTargets,
  detectExplicitCountry,
  extractCoordsFromMapsUrl,
  haversineKm,
  isAllowedGoogleMapsResolveUrl,
  isGoogleMapsShortUrl,
  isNonLocationPlaceholder,
  parseCoordPair,
  resolveMissingPinCoords,
  selectBestGeocodeCandidate,
} from "@/lib/planMaps";

describe("extractCoordsFromMapsUrl", () => {
  it("extracts exact place pin from !3d!4d over @ viewport coords", () => {
    const url =
      "https://www.google.com/maps/place/Grand+Hyatt+Melbourne/@-37.8150,144.9700,17z/data=!3m1!4b1!4m9!3m8!1s0x0:0x0!8m2!3d-37.81475!4d144.97028!16s%2Fg%2F11c";
    expect(extractCoordsFromMapsUrl(url)).toEqual({
      lat: -37.81475,
      lng: 144.97028,
    });
  });

  it("extracts @lat,lng viewport coordinates", () => {
    const url = "https://www.google.com/maps/@35.681236,139.767125,15z";
    expect(extractCoordsFromMapsUrl(url)).toEqual({
      lat: 35.681236,
      lng: 139.767125,
    });
  });

  it("extracts q=lat,lng and ll=lat,lng query params", () => {
    expect(
      extractCoordsFromMapsUrl("https://maps.google.com/?q=-38.3304,144.3256"),
    ).toEqual({ lat: -38.3304, lng: 144.3256 });
    expect(
      extractCoordsFromMapsUrl("https://maps.google.com/?ll=1.3521,103.8198"),
    ).toEqual({ lat: 1.3521, lng: 103.8198 });
  });

  it("rejects out-of-range coordinates or invalid inputs", () => {
    expect(
      extractCoordsFromMapsUrl("https://maps.google.com/?q=95.12,144.97"),
    ).toBeNull();
    expect(
      extractCoordsFromMapsUrl("https://maps.google.com/?q=-37.81,185.0"),
    ).toBeNull();
    expect(extractCoordsFromMapsUrl("")).toBeNull();
    expect(extractCoordsFromMapsUrl(null)).toBeNull();
  });
});

describe("parseCoordPair", () => {
  it("parses comma or whitespace separated lat/lng", () => {
    expect(parseCoordPair("-37.81475, 144.97028")).toEqual({
      lat: -37.81475,
      lng: 144.97028,
    });
    expect(parseCoordPair("35.6812 139.7671")).toEqual({
      lat: 35.6812,
      lng: 139.7671,
    });
    expect(parseCoordPair("not coords")).toBeNull();
  });
});

describe("buildGoogleMapsPlaceUrl", () => {
  it("preserves a valid custom Google Maps URL", () => {
    const custom = "https://maps.app.goo.gl/abc123XYZ";
    expect(
      buildGoogleMapsPlaceUrl({
        name: "Grand Hyatt",
        lat: -37.81475,
        lng: 144.97028,
        existingUrl: custom,
      }),
    ).toBe(custom);
  });

  it("builds a Universal api=1 search URL from compact 5-decimal coordinates", () => {
    expect(
      buildGoogleMapsPlaceUrl({
        name: "Grand Hyatt",
        lat: -37.81475321,
        lng: 144.97028199,
      }),
    ).toBe(
      "https://www.google.com/maps/search/?api=1&query=-37.81475%2C144.97028",
    );
  });

  it("falls back to name + address when coordinates are absent", () => {
    expect(
      buildGoogleMapsPlaceUrl({
        name: "Block Arcade",
        address: "282 Collins St, Melbourne",
      }),
    ).toBe(
      "https://www.google.com/maps/search/?api=1&query=Block%20Arcade%2C%20282%20Collins%20St%2C%20Melbourne",
    );
  });

  it("returns null when no location info is provided", () => {
    expect(buildGoogleMapsPlaceUrl({})).toBeNull();
  });
});

describe("buildGoogleMapsDirectionsUrl", () => {
  it("builds a multi-stop Universal directions URL with %7C delimiters and 5-decimal coords", () => {
    const url = buildGoogleMapsDirectionsUrl(
      [
        { lat: -37.814754, lng: 144.970281 },
        { lat: -37.807582, lng: 144.956789 },
        { lat: -37.818271, lng: 144.967062 },
      ],
      "walking",
    );
    expect(url).toBe(
      "https://www.google.com/maps/dir/?api=1&origin=-37.81475%2C144.97028&destination=-37.81827%2C144.96706&waypoints=-37.80758%2C144.95679&travelmode=walking",
    );
  });

  it("enforces the 9-intermediate-waypoint cap", () => {
    const stops = Array.from({ length: 15 }, (_, idx) => ({
      lat: -37.8 + idx * 0.01,
      lng: 144.9 + idx * 0.01,
    }));
    const url = buildGoogleMapsDirectionsUrl(stops, "driving");
    expect(url).not.toBeNull();
    const waypointsParam = new URL(url!).searchParams.get("waypoints") ?? "";
    const waypoints = waypointsParam.split("|").filter(Boolean);
    expect(waypoints.length).toBeLessThanOrEqual(9);
  });

  it("enforces the 2,048-character URL safety limit gracefully", () => {
    const longStops = Array.from({ length: 12 }, (_, idx) => ({
      name: `Very Long Landmark Name Number ${idx + 1} With Extra Descriptive Text`,
      address: `${idx + 100} Super Long Boulevard Street Name, Metropolitan District, Melbourne Victoria 3000 Australia ${"X".repeat(160)}`,
    }));
    const url = buildGoogleMapsDirectionsUrl(longStops, "driving");
    expect(url).not.toBeNull();
    expect(url!.length).toBeLessThanOrEqual(2048);
  });

  it("returns null when fewer than 2 distinct stops are provided", () => {
    expect(
      buildGoogleMapsDirectionsUrl([{ lat: -37.81475, lng: 144.97028 }]),
    ).toBeNull();
    expect(
      buildGoogleMapsDirectionsUrl([
        { lat: -37.81475, lng: 144.97028 },
        { lat: -37.81475, lng: 144.97028 },
      ]),
    ).toBeNull();
  });
});

describe("buildOverviewStayPoints", () => {
  it("groups consecutive nights at the same stay and builds geodesic route segments", () => {
    const summary = buildOverviewStayPoints([
      {
        id: "d1",
        day_number: 1,
        sort_order: 0,
        title: "Day 1",
        night_area: "Torquay",
        stay_name: "RACV Torquay Resort",
        stay_map_url: null,
        stay_latitude: -38.3212,
        stay_longitude: 144.3401,
      },
      {
        id: "d2",
        day_number: 2,
        sort_order: 1,
        title: "Day 2",
        night_area: "Torquay",
        stay_name: "RACV Torquay Resort",
        stay_map_url: null,
        stay_latitude: -38.3212,
        stay_longitude: 144.3401,
      },
      {
        id: "d3",
        day_number: 3,
        sort_order: 2,
        title: "Day 3",
        night_area: "Collingwood",
        stay_name: "Veriu Collingwood",
        stay_map_url: null,
        stay_latitude: -37.8012,
        stay_longitude: 144.9876,
      },
      {
        id: "d4",
        day_number: 4,
        sort_order: 3,
        title: "Day 4",
        night_area: "Collingwood",
        stay_name: "Veriu Collingwood",
        stay_map_url: null,
        stay_latitude: -37.8012,
        stay_longitude: 144.9876,
      },
      {
        id: "d5",
        day_number: 5,
        sort_order: 4,
        title: "Day 5",
        night_area: "Collingwood",
        stay_name: "Veriu Collingwood",
        stay_map_url: null,
        stay_latitude: -37.8012,
        stay_longitude: 144.9876,
      },
    ]);

    expect(summary.stays).toHaveLength(2);
    expect(summary.stays[0].nightBadge).toBe("N1-2");
    expect(summary.stays[0].label).toBe("N1-2 · Torquay");
    expect(summary.stays[1].nightBadge).toBe("N3-5");
    expect(summary.stays[1].label).toBe("N3-5 · Collingwood");
    expect(summary.routeSegments).toHaveLength(1);
    expect(summary.routeSegments[0].length).toBeGreaterThan(2);
    expect(summary.directionsUrl).toContain("https://www.google.com/maps/dir/?api=1");
  });

  it("falls back to lodging/hotel stops when plan_days stay coords are empty", () => {
    const summary = buildOverviewStayPoints(
      [
        {
          id: "d1",
          day_number: 1,
          sort_order: 0,
          title: "Arrival",
          night_area: "Melbourne CBD",
          stay_name: null,
          stay_map_url: null,
          stay_latitude: null,
          stay_longitude: null,
        },
      ],
      [
        {
          id: "s1",
          day_id: "d1",
          title: "Coffee at Patricia",
          address: null,
          map_url: null,
          notes: null,
          latitude: -37.8136,
          longitude: 144.956,
          sort_order: 0,
        },
        {
          id: "s2",
          day_id: "d1",
          title: "Check-in at Grand Hyatt Melbourne",
          address: "123 Collins St",
          map_url: null,
          notes: "Hotel check-in",
          latitude: -37.81475,
          longitude: 144.97028,
          sort_order: 1,
        },
      ],
    );

    expect(summary.stays).toHaveLength(1);
    expect(summary.stays[0].nightBadge).toBe("N1");
    expect(summary.stays[0].lat).toBe(-37.81475);
    expect(summary.stays[0].lng).toBe(144.97028);
  });

  it("computes haversine distance and geodesic segments sensibly", () => {
    const dist = haversineKm(
      { lat: -37.8136, lng: 144.9631 },
      { lat: -38.3304, lng: 144.3256 },
    );
    expect(dist).toBeGreaterThan(70);
    expect(dist).toBeLessThan(90);

    const seg = buildGeodesicSegment(
      { lat: -37.8136, lng: 144.9631 },
      { lat: -38.3304, lng: 144.3256 },
      10,
    );
    expect(seg).toHaveLength(11);
  });
});

describe("collectMissingPinTargets", () => {
  it("ignores blank departure-day stays and already-pinned items", () => {
    const targets = collectMissingPinTargets(
      "Australia",
      [
        {
          id: "d1",
          day_number: 1,
          sort_order: 0,
          night_area: "Melbourne CBD",
          stay_name: "Grand Hyatt Melbourne",
          stay_map_url: null,
          stay_latitude: -37.81475,
          stay_longitude: 144.97028,
        },
        {
          id: "d2",
          day_number: 2,
          sort_order: 1,
          night_area: "Torquay",
          stay_name: "RACV Torquay Resort",
          stay_map_url: null,
          stay_latitude: null,
          stay_longitude: null,
        },
        {
          id: "d3",
          day_number: 3,
          sort_order: 2,
          night_area: null,
          stay_name: null,
          stay_map_url: null,
          stay_latitude: null,
          stay_longitude: null,
        },
      ],
      [
        {
          id: "s1",
          day_id: "d1",
          title: "Pinned Stop",
          address: "Melbourne",
          map_url: null,
          latitude: -37.81,
          longitude: 144.96,
          sort_order: 0,
        },
        {
          id: "s2",
          day_id: "d2",
          title: "Bells Beach Lookout",
          address: "Bells Beach VIC",
          map_url: null,
          latitude: null,
          longitude: null,
          sort_order: 0,
        },
      ],
    );

    expect(targets).toHaveLength(2);
    expect(targets[0]).toMatchObject({
      id: "stay:d2",
      kind: "stay",
      dayId: "d2",
      label: "RACV Torquay Resort",
    });
    expect(targets[0].queries[0]).toBe("RACV Torquay Resort, Australia");
    expect(targets[0].queries).toContain("Torquay, Australia");

    expect(targets[1]).toMatchObject({
      id: "stop:s2",
      kind: "stop",
      stopId: "s2",
      label: "Bells Beach Lookout",
    });
    expect(targets[1].queries[0]).toBe("Bells Beach VIC, Australia");
    expect(targets[1].queries).toContain("Bells Beach Lookout, Australia");
  });
});

describe("buildProgressiveGeocodeQueries", () => {
  it("builds clean progressive fallbacks for stops without over-concatenation", () => {
    const queries = buildProgressiveGeocodeQueries({
      kind: "stop",
      title: "Royal Exhibition Building & Carlton Gardens",
      address: "9 Nicholson St, Carlton VIC 3053",
      nightArea: "Melbourne CBD",
      country: "Australia",
    });
    expect(queries[0]).toBe("9 Nicholson St, Carlton VIC 3053, Australia");
    expect(queries).toContain("9 Nicholson St, Carlton VIC 3053");
    expect(queries).toContain("Royal Exhibition Building, Australia");
  });

  it("extracts coordinates locally from existingUrl without hitting Photon", async () => {
    const coords = await resolveMissingPinCoords({
      existingUrl: "https://maps.google.com/?q=-38.3304,144.3256",
      queries: ["Should Not Be Needed"],
      expectedCountry: "Australia",
      isBroadStay: false,
    });
    expect(coords).toEqual({ lat: -38.3304, lng: 144.3256 });
  });
});

describe("country-bias protection and candidate validation", () => {
  it("does not append Australia to Bali airport transit or Ngurah Rai International Airport, Bali", () => {
    const transitQueries = buildProgressiveGeocodeQueries({
      kind: "stay",
      title: "Bali airport transit",
      nightArea: "Bali",
      country: "Australia",
    });
    expect(transitQueries.length).toBeGreaterThan(0);
    expect(transitQueries.every((q) => !/australia/i.test(q))).toBe(true);
    expect(transitQueries.some((q) => /indonesia/i.test(q))).toBe(true);

    const airportQueries = buildProgressiveGeocodeQueries({
      kind: "stop",
      title: "Ngurah Rai International Airport, Bali",
      address: "Ngurah Rai International Airport, Bali",
      country: "Australia",
    });
    expect(airportQueries.every((q) => !/australia/i.test(q))).toBe(true);
    expect(detectExplicitCountry("Ngurah Rai International Airport, Bali")).toBe(
      "Indonesia",
    );
  });

  it("rejects Australian matches when expected country is Indonesia or Singapore", () => {
    const rejectedAus = selectBestGeocodeCandidate(
      [
        {
          lat: -33.8688,
          lng: 151.2093,
          name: "Bali Street",
          country: "Australia",
          osmKey: "highway",
          osmValue: "residential",
          type: "street",
        },
      ],
      { expectedCountry: "Indonesia", isBroadStay: true },
    );
    expect(rejectedAus).toBeNull();

    const singaporePick = selectBestGeocodeCandidate(
      [
        {
          lat: -33.75,
          lng: 150.99,
          name: "Singapore Road",
          country: "Australia",
          osmKey: "highway",
          osmValue: "residential",
          type: "street",
        },
        {
          lat: 1.3521,
          lng: 103.8198,
          name: "Singapore",
          country: "Singapore",
          osmKey: "place",
          osmValue: "country",
          type: "country",
        },
      ],
      { expectedCountry: "Singapore", isBroadStay: true },
    );
    expect(singaporePick).toEqual({ lat: 1.3521, lng: 103.8198 });
  });

  it("still biases local ambiguous places like Esperance or Torquay to plan.country", () => {
    const esperance = buildProgressiveGeocodeQueries({
      kind: "stay",
      title: "Esperance",
      nightArea: "Esperance",
      country: "Australia",
    });
    expect(esperance[0]).toBe("Esperance, Australia");

    const torquay = buildProgressiveGeocodeQueries({
      kind: "stop",
      title: "Torquay",
      address: "Torquay",
      country: "Australia",
    });
    expect(torquay[0]).toBe("Torquay, Australia");
  });

  it("skips generic non-location stay placeholders like Home, In transit, or Campervan", () => {
    expect(isNonLocationPlaceholder("Home")).toBe(true);
    expect(isNonLocationPlaceholder("In transit")).toBe(true);
    expect(isNonLocationPlaceholder("Overnight flight")).toBe(true);
    expect(isNonLocationPlaceholder("Campervan")).toBe(true);
    expect(isNonLocationPlaceholder("Singapore")).toBe(false);
    expect(isNonLocationPlaceholder("Bali airport transit")).toBe(false);

    const targets = collectOverviewMissingStayTargets("Australia", [
      {
        id: "d-home",
        day_number: 1,
        sort_order: 0,
        night_area: "Home",
        stay_name: "Home",
        stay_map_url: null,
        stay_latitude: null,
        stay_longitude: null,
      },
      {
        id: "d-van",
        day_number: 2,
        sort_order: 1,
        night_area: null,
        stay_name: "Campervan",
        stay_map_url: null,
        stay_latitude: null,
        stay_longitude: null,
      },
      {
        id: "d-esp",
        day_number: 3,
        sort_order: 2,
        night_area: "Esperance",
        stay_name: "Esperance Bay Holiday Park",
        stay_map_url: null,
        stay_latitude: null,
        stay_longitude: null,
      },
    ]);
    expect(targets.map((t) => t.id)).toEqual(["stay:d-esp"]);
  });
});

describe("Google Maps short-link allowlist (SSRF guard)", () => {
  it("allows only valid Google Maps hosts and paths", () => {
    expect(
      isAllowedGoogleMapsResolveUrl("https://maps.app.goo.gl/abc123XYZ"),
    ).not.toBeNull();
    expect(
      isAllowedGoogleMapsResolveUrl("https://goo.gl/maps/abc123XYZ"),
    ).not.toBeNull();
    expect(
      isAllowedGoogleMapsResolveUrl("https://maps.google.com/?q=Bali"),
    ).not.toBeNull();
    expect(
      isAllowedGoogleMapsResolveUrl("https://www.google.com/maps/place/Ubud"),
    ).not.toBeNull();

    expect(isGoogleMapsShortUrl("https://maps.app.goo.gl/abc123XYZ")).toBe(true);
    expect(isGoogleMapsShortUrl("https://goo.gl/maps/abc123XYZ")).toBe(true);
    expect(isGoogleMapsShortUrl("https://www.google.com/maps/place/Ubud")).toBe(false);
  });

  it("rejects non-Google hosts, metadata IPs, non-maps paths, credentials, and custom ports", () => {
    expect(isAllowedGoogleMapsResolveUrl("http://169.254.169.254/latest/meta-data")).toBeNull();
    expect(isAllowedGoogleMapsResolveUrl("http://127.0.0.1:3000/api/plans")).toBeNull();
    expect(isAllowedGoogleMapsResolveUrl("https://evil.example.com/maps")).toBeNull();
    expect(isAllowedGoogleMapsResolveUrl("https://www.google.com/search?q=bali")).toBeNull();
    expect(isAllowedGoogleMapsResolveUrl("https://goo.gl/other-path")).toBeNull();
    expect(isAllowedGoogleMapsResolveUrl("https://user:pass@maps.app.goo.gl/abc")).toBeNull();
    expect(isAllowedGoogleMapsResolveUrl("https://maps.app.goo.gl:8443/abc")).toBeNull();
    expect(isAllowedGoogleMapsResolveUrl("file:///etc/passwd")).toBeNull();
  });
});

describe("per-day vs overview missing-pin scoping", () => {
  it("scopes overview to overnight stays only and day map to active day stops only", () => {
    const days = [
      {
        id: "d1",
        day_number: 1,
        sort_order: 0,
        night_area: "Seminyak",
        stay_name: "Alila Seminyak",
        stay_map_url: null,
        stay_latitude: null,
        stay_longitude: null,
      },
      {
        id: "d2",
        day_number: 2,
        sort_order: 1,
        night_area: "Ubud",
        stay_name: "Alaya Resort Ubud",
        stay_map_url: null,
        stay_latitude: null,
        stay_longitude: null,
      },
    ];
    const stops = [
      {
        id: "s1",
        day_id: "d1",
        title: "Ngurah Rai International Airport",
        address: "Bali, Indonesia",
        map_url: null,
        latitude: null,
        longitude: null,
        sort_order: 0,
      },
      {
        id: "s2",
        day_id: "d2",
        title: "Tegalalang Rice Terrace",
        address: "Ubud, Bali",
        map_url: null,
        latitude: null,
        longitude: null,
        sort_order: 0,
      },
    ];

    const overviewTargets = collectOverviewMissingStayTargets("Indonesia", days);
    expect(overviewTargets.map((t) => t.id)).toEqual(["stay:d1", "stay:d2"]);

    const day1Targets = collectDayMissingStopTargets("Indonesia", days[0], stops);
    expect(day1Targets.map((t) => t.id)).toEqual(["stop:s1"]);

    const day2Targets = collectDayMissingStopTargets("Indonesia", days[1], stops);
    expect(day2Targets.map((t) => t.id)).toEqual(["stop:s2"]);
  });
});
