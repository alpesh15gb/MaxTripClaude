import { describe, expect, it, beforeEach } from "vitest";
import { canSearchLive, resetSearchLimits, takeLiveSearch, type Visitor } from "@/lib/search/limit";

describe("live search limit", () => {
  beforeEach(() => resetSearchLimits());
  const v: Visitor = { keys: [["v:abc", 3], ["ip:1.2.3.4", 12]] };

  it("allows a few live searches a minute, then refuses until the minute passes", () => {
    const t = 1_000_000;
    for (let i = 0; i < 3; i++) takeLiveSearch(v, t + i);
    expect(canSearchLive(v, t + 10)).toBe(false);
    expect(() => takeLiveSearch(v, t + 10)).toThrow(/wait a moment/);
    expect(canSearchLive(v, t + 61_000)).toBe(true);
  });

  it("limits a busy network address across visitors", () => {
    const t = 2_000_000;
    for (let i = 0; i < 12; i++) takeLiveSearch({ keys: [[`v:${i}`, 3], ["ip:9.9.9.9", 12]] }, t);
    expect(canSearchLive({ keys: [["v:new", 3], ["ip:9.9.9.9", 12]] }, t)).toBe(false);
  });

  it("never limits outside a request", () => {
    expect(() => takeLiveSearch(null)).not.toThrow();
  });
});
