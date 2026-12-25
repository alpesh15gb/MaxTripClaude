import { existsSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { MAXI_POSES } from "@/components/maxi";

const file = (n: string) => `public/brand/maxi/${n}.webp`;

/** Width and height from a WebP file with transparency (VP8X header). */
function size(path: string) {
  const b = readFileSync(path);
  expect(b.toString("latin1", 12, 16)).toBe("VP8X");
  return [b.readUIntLE(24, 3) + 1, b.readUIntLE(27, 3) + 1];
}

describe("Maxi, the mascot", () => {
  it.each(Object.entries(MAXI_POSES))("%s has its picture, at the size the page reserves, and it is light", (pose, dims) => {
    expect(size(file(pose))).toEqual([...dims]);
    expect(statSync(file(pose)).size).toBeLessThan(40_000);
  });

  it("the chat button and the plane on the flight arc have theirs", () => {
    expect(existsSync(file("chat-button"))).toBe(true);
    expect(existsSync(file("arc"))).toBe(true);
  });
});
