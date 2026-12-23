import { beforeEach, describe, expect, it, vi } from "vitest";

const hdr = vi.hoisted(() => ({ value: {} as Record<string, string> }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(hdr.value), cookies: async () => ({ get: () => undefined }) }));

import { addressKey, addressOf } from "@/lib/client-ip";
import { TtlMap } from "@/lib/ttl-map";
import { allow, resetRateLimits } from "@/lib/rate-limit";
import { parseFlightSearch } from "@/lib/flight-search-params";
import { parseCabSearch, parseHotelSearch } from "@/lib/search-params";
import { recoveryMessage } from "@/lib/admin/recovery";
import { prune } from "@/lib/search/store";
import { searchError } from "@/lib/search/friendly";
import { SupplierError } from "@/lib/providers/types";
import { db } from "@/lib/db";

beforeEach(() => resetRateLimits());

describe("who a request is counted against", () => {
  it("never trusts the part of X-Forwarded-For the client wrote", () => {
    expect(addressOf(new Headers({ "x-forwarded-for": "9.9.9.9, 203.0.113.5" }))).toBe("203.0.113.5");
    expect(addressOf(new Headers({ "x-real-ip": "203.0.113.6", "x-forwarded-for": "9.9.9.9" }))).toBe("203.0.113.6");
  });
  it("counts an IPv6 customer by their /64", () => {
    expect(addressKey("2001:db8:1:2:aaaa::1")).toBe(addressKey("2001:db8:1:2:bbbb::9"));
    expect(addressKey("2001:db8:1:3::1")).not.toBe(addressKey("2001:db8:1:2::1"));
    expect(addressKey("not an address")).toBeNull();
  });
  it("stops at the limit", () => {
    expect([1, 2, 3].map(() => allow("k", 2, 1000, 0))).toEqual([true, true, false]);
    expect(allow("k", 2, 1000, 1001)).toBe(true);
  });
});

describe("search input", () => {
  it("only accepts airports and cities we know", () => {
    expect(parseFlightSearch({ from: "DEL", to: "BOM" })).not.toBeNull();
    expect(parseFlightSearch({ from: "DEL", to: "XQZ" })).toBeNull();
    expect(parseFlightSearch({ from: "DEL", to: "DEL" })).toBeNull();
    expect(parseHotelSearch({ city: "NOWHERE" })).toBeNull();
  });
  it("keeps cab places to one line of a sensible length", () => {
    const q = parseCabSearch({ from: `Airport\n${"x".repeat(5000)}`, to: "Hotel" });
    expect(q!.from.length).toBeLessThanOrEqual(300);
    expect(q!.from).not.toContain("\n");
  });
  it("shows only our own messages", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(searchError(new SupplierError("Invalid apikey 1234", "1008"), "Sorry")).toBe("Sorry");
    expect(searchError(new SupplierError("Please slow down", "SEARCH_LIMIT"), "Sorry")).toBe("Please slow down");
  });
});

it("limits a map by number and by size", () => {
  const few = new TtlMap<string>(60_000, 2);
  for (const k of ["a", "b", "c"]) few.set(k, k);
  expect([few.get("a"), few.get("b"), few.get("c")]).toEqual([undefined, "b", "c"]);
  const small = new TtlMap<string>(60_000, 100, 100);
  small.set("a", "x".repeat(60));
  small.set("b", "x".repeat(60));
  expect([small.get("a"), small.get("b")?.length]).toEqual([undefined, 60]);
});

it("leaves links and line breaks out of the message staff copy", () => {
  const m = recoveryMessage({ product: "CAB", search: null, searchLabel: "Pay at evil.example/pay", itemLabel: null, itemPrice: null, name: "http://evil.example\nHi" } as never, "1800");
  expect(m).not.toContain("evil.example");
  expect(m).toContain("your trip");
});

it("keeps saved searches under the cap, dropping the oldest", async () => {
  await db.searchSnapshot.deleteMany();
  const later = new Date(Date.now() + 3600_000);
  for (let i = 0; i < 5; i++) await db.searchSnapshot.create({ data: { key: `t${i}`, value: "x", at: new Date(1000 * i), staleUntil: later } });
  await prune(3);
  expect((await db.searchSnapshot.findMany({ orderBy: { key: "asc" } })).map((r) => r.key)).toEqual(["t2", "t3", "t4"]);
});

it("keeps part of the daily background searches for popular routes, whoever asks", async () => {
  const { enqueue, resetBackground } = await import("@/lib/search/background");
  vi.stubEnv("SEARCH_BACKGROUND_PER_DAY", "100");
  resetBackground();
  let n = 0;
  const wait = () => new Promise(() => {});
  const add = (ip: string, v: string) => enqueue(`k${n++}`, wait, { force: true, visitor: { keys: [[`v:${v}`, 9], [`ip:${ip}`, 9]] } });
  const added = (times: number, ip: string, v: (i: number) => string) => Array.from({ length: times }, (_, i) => add(ip, v(i))).filter(Boolean).length;
  expect(added(50, "1.1.1.1", () => "one")).toBe(10); // one browser
  expect(added(50, "1.1.1.1", (i) => `new${i}`)).toBe(10); // the same address with new cookies
  const rest = Array.from({ length: 10 }, (_, a) => added(50, `2.2.2.${a}`, (i) => `x${a}-${i}`)).reduce((a, b) => a + b, 0);
  expect(20 + rest).toBeLessThanOrEqual(71);
  expect(enqueue("warm", wait, { force: true })).toBe(true); // popular routes still get in
  resetBackground();
  vi.unstubAllEnvs();
});
