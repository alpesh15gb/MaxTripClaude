import { describe, expect, it } from "vitest";
import { airportOf, ALL_AIRPORTS, searchAllAirports, utcOffset } from "@/lib/airports";
import { AIRPORTS, isDomestic, searchAirports } from "@/lib/providers/mock/data";
import { parseFlightSearch } from "@/lib/flight-search-params";
import { mockFlights } from "@/lib/providers/mock/flights";
import { destinationCountries } from "@/lib/providers/tripsafe/countries";
import { countryCode, KNOWN_COUNTRIES, sceneFor } from "@/lib/scenes";
import { parseRouteSlug, POPULAR_ROUTES, routeSlug } from "@/lib/site/routes";

const first = (q: string) => searchAllAirports(q)[0]?.code;
const codes = (q: string, n = 8) => searchAllAirports(q, n).map((a) => a.code);

describe("the airport list", () => {
  it("covers the world, once each, with complete details", () => {
    expect(ALL_AIRPORTS.length).toBeGreaterThan(4000);
    expect(new Set(ALL_AIRPORTS.map((a) => a.code)).size).toBe(ALL_AIRPORTS.length);
    for (const a of ALL_AIRPORTS) {
      expect(a.code).toMatch(/^[A-Z]{3}$/);
      expect(a.city && a.name && a.country, a.code).toBeTruthy();
      expect(Math.abs(a.lat) <= 90 && Math.abs(a.lng) <= 180, a.code).toBe(true);
      if (a.country !== "India") expect(a.tz, a.code).toBeTruthy();
    }
    for (const c of "PAT YYZ FCO HND LGW EWR LAX MEL AKL JNB GRU IST NMI DXN AYJ JFK DEL".split(" ")) expect(airportOf(c), c).toBeTruthy();
  });

  it("keeps every Indian airport in the short list, so domestic trips are recognised everywhere", () => {
    const short = new Set(AIRPORTS.map((a) => a.code));
    for (const a of ALL_AIRPORTS.filter((x) => x.country === "India")) expect(short.has(a.code), a.code).toBe(true);
    expect(isDomestic("PAT", "IXR")).toBe(true);
    expect(isDomestic("PAT", "YYZ")).toBe(false);
  });

  it("writes countries in a way the scenes and the insurer both understand", () => {
    for (const country of new Set(ALL_AIRPORTS.map((a) => a.country))) {
      const iso = countryCode(country);
      expect(KNOWN_COUNTRIES, country).toContain(iso);
      expect(destinationCountries(country), country).toEqual([iso]);
    }
    for (const a of ALL_AIRPORTS) expect(sceneFor(a).spec, a.code).toBeTruthy();
  });
});

describe("airport search", () => {
  it("puts the airport people mean first", () => {
    const want: Record<string, string> = { goa: "GOI", del: "DEL", delhi: "DEL", mumbai: "BOM", bombay: "BOM", bangalore: "BLR", patna: "PAT", vizag: "VTZ", trichy: "TRZ", calicut: "CCJ", toronto: "YYZ", rome: "FCO", york: "JFK", "new york": "JFK", london: "LHR", heathrow: "LHR", paris: "CDG", tokyo: "NRT", yyz: "YYZ", melbourne: "MEL", "sao paulo": "GRU", istanbul: "IST", mecca: "JED", saigon: "SGN", dubai: "DXB", leh: "IXL", bali: "DPS", "delhi india": "DEL", "st petersburg": "LED" };
    const got = Object.fromEntries(Object.keys(want).map((q) => [q, first(q)]));
    expect(got).toEqual(want);
  });
  it("lists every airport of a city, and a country's airports", () => {
    expect(codes("london")).toEqual(expect.arrayContaining(["LHR", "LGW", "STN", "LTN", "LCY"]));
    expect(codes("new york")).toEqual(expect.arrayContaining(["JFK", "LGA", "EWR"]));
    expect(searchAllAirports("italy", 10).every((a) => a.country === "Italy")).toBe(true);
    expect(codes("goa").slice(0, 3)).toEqual(["GOI", "GOA", "GOX"]);
  });
  it("finds nothing for nonsense, and shows the popular ones before anything is typed", () => {
    expect(codes("qqqqzz")).toEqual([]);
    expect(searchAllAirports("", 3).map((a) => a.code)).toEqual(["DEL", "BOM", "BLR"]);
    expect(searchAirports("patna")[0].code).toBe("PAT");
  });
});

describe("searching new airports", () => {
  it("accepts any listed airport and still refuses unknown codes", () => {
    expect(parseFlightSearch({ from: "pat", to: "yyz" })).toMatchObject({ from: "PAT", to: "YYZ" });
    for (const to of ["XQZ", "ZZZ", "constructor", "__proto__", "YYZ|DEL", "YY"]) expect(parseFlightSearch({ from: "PAT", to }), to).toBeNull();
  });

  it("uses each airport's own time zone, summer time included", () => {
    expect(utcOffset("DEL", "2027-01-15")).toBe(5.5);
    expect(utcOffset("KTM", "2027-01-15")).toBe(5.75);
    expect(utcOffset("LHR", "2027-01-15")).toBe(0);
    expect(utcOffset("LHR", "2027-07-15")).toBe(1);
    expect(utcOffset("YYZ", "2027-01-15")).toBe(-5);
    expect(utcOffset("LAX", "2027-07-15")).toBe(-7);
    for (const a of ALL_AIRPORTS) expect(Number.isFinite(utcOffset(a.code, "2027-01-15")), a.code).toBe(true);
  });

  it("gives sandbox flights the right local arrival time", async () => {
    const date = "2027-07-15";
    const r = await mockFlights.search({ from: "DEL", to: "YYZ", date, pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" });
    const o = r.onward[0];
    const utc = (t: string, code: string) => Date.parse(`${t}:00Z`) - utcOffset(code, date) * 3600_000;
    expect((utc(o.segments.at(-1)!.arrive, "YYZ") - utc(o.segments[0].depart, "DEL")) / 60_000).toBe(o.durationMin);
    expect(o.segments.at(-1)!.toCity).toBe("Toronto");
  });

  it("keeps the route pages pointing where they did", () => {
    for (const [from, to] of POPULAR_ROUTES) expect(parseRouteSlug(routeSlug(from, to))).toEqual({ from, to });
  });
});
