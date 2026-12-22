import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// The server's clear-demo command names every table as "cleared" or "kept". A new table has to be put in
// one of the lists, or customer data in it would survive the clean-up unnoticed.
describe("clear-demo", () => {
  it("knows every table", () => {
    const models = [...readFileSync("prisma/schema.prisma", "utf8").matchAll(/^model (\w+)/gm)].map((m) => m[1]);
    const script = readFileSync("deploy/vps/maxtravel-docker.sh", "utf8");
    const list = (name: string) => JSON.parse(script.match(new RegExp(`^const ${name}=(\\[.*\\]);$`, "m"))![1]) as string[];
    expect([...list("CLEAR"), ...list("KEEP")].sort()).toEqual(models.sort());
  });
});
