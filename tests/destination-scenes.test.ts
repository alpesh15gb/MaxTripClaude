import { describe, expect, it } from "vitest";
import { AIRPORTS } from "@/lib/providers/mock/data";
import { countryCode, drawScene, KNOWN_COUNTRIES, sceneFor } from "@/lib/scenes";
import { CITY_SCENES, COUNTRY_SCENES, DRAWINGS, INDIA_REGIONS, REGIONS, SAME_CITY } from "@/lib/scenes/catalog";

const allSpecs = [...Object.values(CITY_SCENES), ...Object.values(COUNTRY_SCENES), ...Object.values(INDIA_REGIONS), ...Object.values(REGIONS).map((r) => r.scene)];
/** Every country and territory the runtime knows a name for. */
const COUNTRIES = (() => {
  const en = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
  const AZ = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
  const notCountries = new Set(["EU", "EZ", "UN", "ZZ", "XA", "XB", "QO", "AC", "CP", "DG", "EA", "IC", "TA", "CQ"]);
  const seen = new Map<string, string>();
  // Retired codes (such as BU for MM) share a name with the current one, which our list has.
  for (const c of AZ.flatMap((a) => AZ.map((b) => a + b))) {
    const name = en.of(c);
    if (name && !notCountries.has(c) && (!seen.has(name) || KNOWN_COUNTRIES.includes(c))) seen.set(name, c);
  }
  return [...seen].map(([name, code]) => ({ name, code }));
})();

const placed = (spec: string) => [...drawScene(spec).matchAll(/<g transform="translate\((\d+) 0\)"><g class="ds-rise"/g)].map((m) => Number(m[1]));

describe("destination scenes", () => {
  it("only uses drawings, grounds and skies that exist", () => {
    for (const spec of allSpecs) {
      const [theme, ground, back, ...items] = spec.split(" ");
      expect(["rose", "gold", "azure", "leaf", "tropic", "alpine", "mist"], spec).toContain(theme);
      expect(["park", "plaza", "sand", "desert", "scrub", "savanna", "snow", "water"], spec).toContain(ground);
      expect(["old", "modern", "palms", "hills", "peaks", "dunes"], spec).toContain(back);
      expect(items.length, spec).toBeGreaterThan(0);
      // A third of the scene is what a phone shows, so nothing may stand on top of its neighbour.
      const xs = placed(spec).sort((a, b) => a - b);
      for (let i = 1; i < xs.length; i++) expect(xs[i] - xs[i - 1], spec).toBeGreaterThanOrEqual(150);
      for (const i of items) expect(Object.keys(DRAWINGS), spec).toContain(i.split("@")[0]);
    }
    for (const to of Object.values(SAME_CITY)) expect(CITY_SCENES[to], to).toBeTruthy();
  });

  it("draws clean, reasonably small SVG", () => {
    for (const spec of new Set(allSpecs)) {
      const svg = drawScene(spec);
      expect(svg, spec).not.toMatch(/NaN|undefined|null|Infinity/);
      expect(svg.match(/<g[ >]/g)?.length, spec).toBe(svg.match(/<\/g>/g)?.length);
      expect(svg.length, spec).toBeLessThan(120_000);
    }
  });

  it("shows real monuments for every city we started with", () => {
    const first44 = "DEL BOM BLR HYD MAA CCU GOI GOX AMD PNQ COK JAI LKO ATQ SXR IXL IXB GAU TRV IXC VNS UDR IXZ NAG IDR BBI DXB AUH SIN BKK KUL DPS MLE CMB KTM DOH LHR CDG FRA JFK SFO SYD NRT HKT".split(" ");
    for (const code of first44) {
      const s = sceneFor({ code });
      expect(s.level, code).toBe("city");
      expect(s.places.length, code).toBeGreaterThanOrEqual(3);
    }
    expect(sceneFor({ code: "DEL" }).places).toContain("India Gate");
    expect(sceneFor({ code: "GOX" }).places).toEqual(sceneFor({ code: "GOI" }).places);
  });

  it("knows the country of every airport in the list", () => {
    for (const a of AIRPORTS) expect(KNOWN_COUNTRIES, `${a.code} ${a.country}`).toContain(countryCode(a.country));
  });

  it("places every country, by code or by name", () => {
    expect(COUNTRIES.length).toBeGreaterThan(240);
    const missing = COUNTRIES.filter((c) => !KNOWN_COUNTRIES.includes(c.code) || countryCode(c.name) !== c.code);
    expect(missing).toEqual([]);
  });

  it("says where a landmark is when the flight lands somewhere else", () => {
    const lyon = sceneFor({ code: "LYS", city: "Lyon", country: "France" });
    expect(lyon.level).toBe("country");
    expect(lyon.places).toContain("Eiffel Tower, Paris");
  });

  it("fits smaller Indian airports to their part of the country", () => {
    const spec = (lat: number, lng: number) => sceneFor({ code: "XXX", country: "India", lat, lng }).spec;
    expect(spec(32.165, 76.263)).toBe(INDIA_REGIONS.himalaya);
    expect(spec(26.965, 94.0)).toBe(INDIA_REGIONS.northeast);
    expect(spec(10.824, 72.176)).toBe(INDIA_REGIONS.islands);
    expect(spec(26.6, 74.8)).toBe(INDIA_REGIONS.desert);
    expect(spec(21.18, 81.739)).toBe(INDIA_REGIONS.heartland);
    expect(spec(11.968, 79.812)).toBe(INDIA_REGIONS.south);
  });

  it("still has a scene when nothing about the airport is known", () => {
    expect(drawScene(sceneFor({ code: "ZZZ" }).spec)).toContain("ds-rise");
    expect(sceneFor({ code: "ZZZ", country: "Nowhere", lat: -20, lng: 178 }).spec).toBe(REGIONS.tropicalIslands.scene);
  });
});
