import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { db } from "@/lib/db";

// The server's clear-demo command names every table as "cleared" or "kept". A new table has to be put in
// one of the lists, or customer data in it would survive the clean-up unnoticed.
describe("clear-demo", () => {
  it("knows every table", () => {
    const models = [...readFileSync("prisma/schema.prisma", "utf8").matchAll(/^model (\w+)/gm)].map((m) => m[1]);
    const script = readFileSync("deploy/vps/maxtravel-docker.sh", "utf8");
    const list = (name: string) => JSON.parse(script.match(new RegExp(`^const ${name}=(\\[.*\\]);$`, "m"))![1]) as string[];
    expect([...list("CLEAR"), ...list("KEEP")].sort()).toEqual(models.sort());
  });

  it("keeps the hotel city list, which takes long to read again", async () => {
    const script = readFileSync("deploy/vps/maxtravel-docker.sh", "utf8");
    const goes = new Function(`return ${script.match(/^const goes=(.*);\r?$/m)![1]}`)() as (table: string, keep: string[]) => object;
    const list = `TJ-HOTEL-REGIONS|DONE|clear-demo-${Date.now()}`;
    const search = `clear-demo-${Date.now()}`;
    for (const key of [list, search]) await db.searchSnapshot.create({ data: { key, value: "{}", at: new Date(), staleUntil: new Date() } });
    const gone = await db.searchSnapshot.findMany({ where: { AND: [{ key: { in: [list, search] } }, goes("SearchSnapshot", ["a"])] } });
    expect(gone.map((r) => r.key)).toEqual([search]);
    expect(goes("User", ["a"])).toEqual({ id: { notIn: ["a"] } });
    expect(goes("Booking", ["a"])).toEqual({});
  });
});
