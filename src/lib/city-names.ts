import { CITIES, CITY_BY_CODE, AIRPORT_BY_CODE } from "@/lib/providers/mock/data";

/** Other names suppliers and maps use for our cities. */
const ALIASES: Record<string, string[]> = {
  GOA: ["Goa", "North Goa", "South Goa", "Panaji", "Panjim", "Calangute", "Candolim", "Baga"],
  DEL: ["New Delhi", "Delhi"],
  BOM: ["Mumbai", "Bombay"],
  BLR: ["Bengaluru", "Bangalore"],
  COK: ["Kochi", "Cochin"],
  MAA: ["Chennai", "Madras"],
  CCU: ["Kolkata", "Calcutta"],
  DPS: ["Bali", "Denpasar"],
};

export const namesOfCity = (code: string) => ALIASES[code] ?? [CITY_BY_CODE[code]?.name ?? code];

const plain = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");
const CODE_OF = new Map(CITIES.flatMap((c) => namesOfCity(c.code).map((n) => [plain(n), c.code] as const)));

/**
 * Our city code for a written place such as "Hyderabad Airport (HYD)" or "MG Road, Bengaluru, Karnataka
 * 560001, India". Only a part that is the city's name counts, so "Delhi Road, Meerut" isn't Delhi.
 */
export function cityOfPlace(place: string): string | undefined {
  const airport = AIRPORT_BY_CODE[/\(([A-Z]{3})\)/.exec(place)?.[1] ?? place.trim().toUpperCase()];
  if (airport) return CODE_OF.get(plain(airport.city));
  // The city comes after the street and the area.
  for (const part of place.split(",").reverse()) {
    const code = CODE_OF.get(plain(part.replace(/\b(international|domestic)?\s*airport\b/i, "")));
    if (code) return code;
  }
  return undefined;
}
