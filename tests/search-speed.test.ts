import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addDays, toDay } from "@/lib/format";
import { cached, cacheStats, clearSearchCache, setSecondLevel, warm, type SecondLevel } from "@/lib/search-cache";
import { dbSecondLevel } from "@/lib/search/store";
import { enqueue, backgroundStats, resetBackground } from "@/lib/search/background";
import { flightPolicy, popularRoutes, recordRouteDemand, shownNet } from "@/lib/search/flights";
import type { FlightSearch, FlightSearchResult } from "@/lib/providers/types";
import { db } from "@/lib/db";

const day = (n: number) => toDay(addDays(new Date(), n));

function memoryL2() {
  const rows = new Map<string, { v: unknown; at: number; staleUntil: number }>();
  const l2: SecondLevel = {
    async load(k) {
      const r = rows.get(k);
      return r && r.staleUntil > Date.now() ? { v: JSON.parse(JSON.stringify(r.v)), at: r.at } : null;
    },
    async save(k, v, at, staleUntil) {
      rows.set(k, { v, at, staleUntil });
    },
  };
  return { l2, rows };
}

afterEach(() => {
  setSecondLevel(null);
  clearSearchCache();
  vi.useRealTimers();
});

describe("search cache second level (survives restarts)", () => {
  it("keeps persisted answers and serves them after the memory is wiped", async () => {
    const { l2, rows } = memoryL2();
    setSecondLevel(l2);
    const policy = { freshMs: 60_000, staleMs: 600_000, persist: true, onRestore: vi.fn() };
    const fetcher = vi.fn(async () => ({ n: 1 }));
    await cached("p", policy, fetcher);
    await new Promise((r) => setTimeout(r, 10));
    expect(rows.has("p")).toBe(true);

    clearSearchCache(); // like a restart
    const again = await cached("p", policy, fetcher);
    expect(again.value).toEqual({ n: 1 });
    expect(again.source).toBe("fresh");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(policy.onRestore).toHaveBeenCalledTimes(1);
    expect(cacheStats().restored).toBe(1);
  });

  it("serves an old persisted answer as stale and refreshes it in the background", async () => {
    const { l2 } = memoryL2();
    setSecondLevel(l2);
    const policy = { freshMs: 1000, staleMs: 600_000, persist: true };
    let n = 0;
    const fetcher = vi.fn(async () => ++n);
    await cached("s", policy, fetcher);
    await new Promise((r) => setTimeout(r, 10));
    clearSearchCache();
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(Date.now() + 5000);
    const res = await cached("s", policy, fetcher);
    expect(res.source).toBe("stale");
    expect(res.value).toBe(1);
    await new Promise((r) => setTimeout(r, 10));
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("doesn't persist searches that aren't marked persist", async () => {
    const { l2, rows } = memoryL2();
    setSecondLevel(l2);
    await cached("np", { freshMs: 1000, staleMs: 2000 }, async () => 1);
    expect(rows.size).toBe(0);
  });

  it("warm() finds a persisted answer instead of calling the supplier", async () => {
    const { l2 } = memoryL2();
    setSecondLevel(l2);
    const policy = { freshMs: 60_000, staleMs: 600_000, persist: true };
    const fetcher = vi.fn(async () => 7);
    await cached("w", policy, fetcher);
    await new Promise((r) => setTimeout(r, 10));
    clearSearchCache();
    expect(await warm("w", policy, fetcher)).toBe("cached");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("stores compressed snapshots in the database and reads them back", async () => {
    const big = { list: Array.from({ length: 500 }, (_, i) => ({ id: `fare-${i}`, total: 4000 + i })) };
    await dbSecondLevel.save("db-key", big, Date.now() - 1000, Date.now() + 60_000);
    const row = await db.searchSnapshot.findUnique({ where: { key: "db-key" } });
    expect(row!.value.length).toBeLessThan(JSON.stringify(big).length / 3);
    const back = await dbSecondLevel.load("db-key");
    expect(back!.v).toEqual(big);
    await dbSecondLevel.save("old-key", big, Date.now() - 10_000, Date.now() - 1);
    expect(await dbSecondLevel.load("old-key")).toBeNull();
  });
});

describe("flight cache windows by days to departure", () => {
  const min = 60_000;
  it("keeps far-off fares longer than near ones", () => {
    expect(flightPolicy({ date: day(1) })).toMatchObject({ freshMs: 2 * min, staleMs: 30 * min, persist: true });
    expect(flightPolicy({ date: day(5) })).toMatchObject({ freshMs: 5 * min, staleMs: 120 * min });
    expect(flightPolicy({ date: day(20) })).toMatchObject({ freshMs: 10 * min, staleMs: 360 * min });
    expect(flightPolicy({ date: day(60) })).toMatchObject({ freshMs: 20 * min, staleMs: 720 * min });
  });
  it("lets the env settings cap the windows", () => {
    vi.stubEnv("FLIGHT_CACHE_FRESH_MIN", "3");
    vi.stubEnv("FLIGHT_CACHE_STALE_MIN", "15");
    expect(flightPolicy({ date: day(60) })).toMatchObject({ freshMs: 3 * min, staleMs: 15 * min });
    vi.unstubAllEnvs();
  });
  it("rebuilds the price-id memory when a search comes back from the database", () => {
    const res = {
      onward: [{ segments: [{ flightNo: "6E 1", depart: `${day(9)}T06:00` }], fares: [{ id: "PID-restored", fareType: "SAVER", cabin: "ECONOMY", total: 4321 }] }],
      return: [],
    } as unknown as FlightSearchResult;
    expect(shownNet("PID-restored")).toBeUndefined();
    flightPolicy({ date: day(9) }).onRestore!(res);
    expect(shownNet("PID-restored")).toBe(4321);
  });
});

describe("demand and background budget", () => {
  beforeEach(() => resetBackground());
  afterEach(() => vi.unstubAllEnvs());

  it("counts route searches and lists the popular ones", async () => {
    const q: FlightSearch = { from: "HYD", to: "GOI", date: day(10), returnDate: day(14), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" };
    await recordRouteDemand(q);
    await recordRouteDemand(q);
    await recordRouteDemand({ ...q, from: "HYD", to: "DEL", returnDate: undefined });
    const top = await popularRoutes(5);
    expect(top[0]).toMatchObject({ origin: "HYD", dest: "GOI", count: 2 });
    expect(top.find((r) => r.origin === "GOI" && r.dest === "HYD")?.count).toBe(2);
  });

  it("stops background searches once the daily budget is used", async () => {
    vi.stubEnv("SUPPLIER_MODE", "tripjack");
    vi.stubEnv("SEARCH_BACKGROUND_PER_DAY", "2");
    vi.stubEnv("SEARCH_BACKGROUND_GAP_MS", "500");
    const run = vi.fn(async () => "started");
    for (let i = 0; i < 4; i++) enqueue(`k${i}`, run);
    expect(enqueue("k3", run)).toBe(false); // already queued
    await new Promise((r) => setTimeout(r, 1600));
    expect(run).toHaveBeenCalledTimes(2);
    expect(backgroundStats()).toMatchObject({ usedToday: 2, perDay: 2, queued: 0 });
  });

  it("does nothing in the sandbox or when switched off", () => {
    vi.stubEnv("SUPPLIER_MODE", "mock");
    expect(enqueue("x", async () => "started")).toBe(false);
    vi.stubEnv("SUPPLIER_MODE", "tripjack");
    vi.stubEnv("SEARCH_BACKGROUND", "off");
    expect(enqueue("y", async () => "started")).toBe(false);
  });
});
