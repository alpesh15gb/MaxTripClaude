import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { addDays, toDay } from "@/lib/format";
import { clearSearchCache } from "@/lib/search-cache";
import { backgroundStats, resetBackground } from "@/lib/search/background";
import { calendarMaxAgeMs, fareCalendar, recordFareDay } from "@/lib/search/fare-calendar";
import { searchFlights } from "@/lib/search/flights";
import type { FlightSearch } from "@/lib/providers/types";

const day = (n: number) => toDay(addDays(new Date(), n));
const route = { from: "HYD", to: "BLR", cabin: "ECONOMY" as const };
const one = (date: string): FlightSearch => ({ ...route, date, pax: { adults: 1, children: 0, infants: 0 } });

beforeAll(async () => {
  await db.fareDay.deleteMany();
  await db.markupRule.deleteMany();
});
afterEach(() => {
  clearSearchCache();
  resetBackground();
  vi.unstubAllEnvs();
});

describe("Fare calendar", () => {
  it("saves the cheapest one-way fare per adult, and skips round trips", async () => {
    const q = one(day(10));
    const { value } = await searchFlights(q);
    await recordFareDay(q, value);
    const row = await db.fareDay.findUniqueOrThrow({ where: { id: `HYD-BLR-ECONOMY-${q.date}` } });
    expect(row.perAdult).toBe(Math.min(...value.onward.map((o) => o.fares[0].perAdult)));
    await recordFareDay({ ...q, date: day(11), returnDate: day(14) }, value);
    expect(await db.fareDay.findUnique({ where: { id: `HYD-BLR-ECONOMY-${day(11)}` } })).toBeNull();
  });

  it("fills blank days in the sandbox and prices every day", async () => {
    const fill = vi.fn(async (q: FlightSearch) => recordFareDay(q, (await searchFlights(q)).value));
    const days = await fareCalendar(route, day(1), 14, { channel: "B2C", fill });
    expect(days).toHaveLength(14);
    expect(days.every((d) => typeof d.price === "number" && d.price > 0)).toBe(true);
    // The day saved by the first test was already there, so it isn't searched again.
    expect(fill).toHaveBeenCalledTimes(13);
  });

  it("leaves old fares blank and never starts before today", async () => {
    const id = `HYD-BLR-ECONOMY-${day(3)}`;
    await db.fareDay.update({ where: { id }, data: { at: new Date(Date.now() - calendarMaxAgeMs(day(3)) - 1000) } });
    const days = await fareCalendar(route, day(-5), 5, { channel: "B2C" });
    expect(days[0].date).toBe(day(0));
    expect(days.find((d) => d.date === day(3))?.price).toBeNull();
  });

  it("in live mode only queues a few background searches", async () => {
    vi.stubEnv("SUPPLIER_MODE", "tripjack");
    vi.stubEnv("TRIPJACK_API_KEY", "x");
    vi.stubEnv("SEARCH_BACKGROUND_GAP_MS", "500");
    const fill = vi.fn(async () => "cached");
    await fareCalendar({ from: "DEL", to: "GOI", cabin: "ECONOMY" }, day(40), 30, { channel: "B2C", fill });
    await new Promise((r) => setTimeout(r, 50));
    expect(fill.mock.calls.length + backgroundStats().queued).toBe(6);
  });

  it("gives near dates a shorter shelf life", () => {
    expect(calendarMaxAgeMs(day(2))).toBeLessThan(calendarMaxAgeMs(day(20)));
    expect(calendarMaxAgeMs(day(20))).toBeLessThan(calendarMaxAgeMs(day(90)));
  });
});
