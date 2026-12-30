// Every airport in the world with an airline code and regular flights. The list comes from
// scripts/build-airports.mjs.
//
// It is about 110 KB compressed. Server code imports it freely. Browser code must not: it uses the
// useAirports hook, which fetches it once, when somebody opens an airport box.
import { AIRPORTS, rankAirports, type Airport } from "@/lib/providers/mock/data";
import { sellsCountry } from "@/lib/site/offer";
import { COUNTRIES, WORLD_ROWS, ZONES } from "./world-data";

export type { Airport };

export const ALL_AIRPORTS: Airport[] = [
  ...AIRPORTS,
  ...WORLD_ROWS.split("\n").map((row) => {
    const [code, cc, lat, lng, zone, rank, city, name, aka] = row.split("|");
    return { code, city, name, country: COUNTRIES[cc], lat: Number(lat), lng: Number(lng), tz: ZONES[Number(zone)], rank: Number(rank), aka };
  }),
];
const BY_CODE = new Map(ALL_AIRPORTS.map((a) => [a.code, a]));

/** The airport for a code, or undefined when we don't know it. Includes places we don't sell at the moment. */
export const airportOf = (code: string): Airport | undefined => BY_CODE.get(code);
export const searchAllAirports = (q: string, limit = 8) => rankAirports(ALL_AIRPORTS.filter((a) => sellsCountry(a.country)), q, limit);

const clocks = new Map<string, Intl.DateTimeFormat>();
/** Hours ahead of UTC at an airport on a day (YYYY-MM-DD), summer time included. */
export function utcOffset(code: string, day: string): number {
  const zone = airportOf(code)?.tz ?? "Asia/Kolkata";
  let clock = clocks.get(zone);
  if (!clock) clocks.set(zone, (clock = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "longOffset" })));
  const name = clock.formatToParts(new Date(`${day}T12:00:00Z`)).find((p) => p.type === "timeZoneName")?.value ?? "";
  const m = /GMT([+-])(\d{2}):(\d{2})/.exec(name);
  return m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) + Number(m[3]) / 60) : 0;
}
