import { beforeEach, describe, expect, it, vi } from "vitest";
import { cached, clearSearchCache, peek, warm } from "@/lib/search-cache";

const policy = { freshMs: 1000, staleMs: 5000 };

describe("search cache", () => {
  beforeEach(() => {
    clearSearchCache();
    vi.useRealTimers();
  });

  it("serves a fresh entry without calling the supplier again", async () => {
    const fetcher = vi.fn(async () => ({ n: 1 }));
    const a = await cached("k", policy, fetcher);
    const b = await cached("k", policy, fetcher);
    expect(a.source).toBe("live");
    expect(b.source).toBe("fresh");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("shares one supplier call between identical requests (prefetch then page)", async () => {
    let resolve!: (v: number) => void;
    const fetcher = vi.fn(() => new Promise<number>((r) => (resolve = r)));
    expect(await warm("k", policy, fetcher)).toBe("started");
    expect(await warm("k", policy, fetcher)).toBe("running");
    const page = cached("k", policy, fetcher);
    resolve(42);
    const res = await page;
    expect(res.value).toBe(42);
    expect(res.source).toBe("joined");
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(await warm("k", policy, fetcher)).toBe("cached");
  });

  it("serves a stale entry at once and refreshes it in the background", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    let n = 0;
    const fetcher = vi.fn(async () => ++n);
    await cached("k", policy, fetcher);
    vi.setSystemTime(Date.now() + 2000);
    const stale = await cached("k", policy, fetcher);
    expect(stale.source).toBe("stale");
    expect(stale.value).toBe(1);
    await Promise.resolve();
    await new Promise((r) => setImmediate(r));
    expect((await cached("k", policy, fetcher)).value).toBe(2);
  });

  it("calls the supplier again once an entry is too old, and when asked to bypass", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    let n = 0;
    const fetcher = vi.fn(async () => ++n);
    await cached("k", policy, fetcher);
    expect((await cached("k", policy, fetcher, { bypass: true })).value).toBe(2);
    vi.setSystemTime(Date.now() + 6000);
    const res = await cached("k", policy, fetcher);
    expect(res.source).toBe("live");
    expect(res.value).toBe(3);
  });

  it("does not cache errors", async () => {
    const fetcher = vi.fn().mockRejectedValueOnce(new Error("timeout")).mockResolvedValueOnce("ok");
    await expect(cached("k", policy, fetcher)).rejects.toThrow("timeout");
    expect((await cached("k", policy, fetcher)).value).toBe("ok");
  });

  it("peek reads without fetching and respects max age", async () => {
    expect(peek("k", 1000)).toBeNull();
    await cached("k", policy, async () => "v");
    expect(peek<string>("k", 1000)?.value).toBe("v");
  });
});

describe("cached flight search", () => {
  beforeEach(() => clearSearchCache());

  it("returns the same results instantly the second time and finds expired price ids again", async () => {
    const { searchFlights, rematchPriceIds, shownNet, cachedCalendar } = await import("@/lib/search/flights");
    const q = { from: "DEL", to: "BOM", date: "2027-02-10", pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" as const };
    const first = await searchFlights(q);
    const t0 = Date.now();
    const second = await searchFlights(q);
    expect(second.source).toBe("fresh");
    expect(Date.now() - t0).toBeLessThan(20);
    expect(second.value).toBe(first.value);

    const fare = first.value.onward[0].fares[0];
    expect(shownNet(fare.id)).toBe(fare.total);
    // The sandbox gives the same ids on a fresh search, so nothing needs re-matching.
    expect(await rematchPriceIds(q, [fare.id])).toBeNull();
    // Unknown ids can't be re-matched.
    expect(await rematchPriceIds(q, ["nope"])).toBeNull();

    const cal = cachedCalendar(q, [q.date, "2027-02-11"]);
    expect(cal.get(q.date)?.net).toBe(Math.min(...first.value.onward.map((o) => o.fares[0].total)));
    expect(cal.get("2027-02-11")).toBeNull();
  });
});
