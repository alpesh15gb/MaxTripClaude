import { afterAll, describe, expect, it } from "vitest";
import { db } from "@/lib/db";
import { getSettings } from "@/lib/pricing";
import { BRAND } from "@/lib/brand";

// Old demo contact details may still be stored in a live database; the real ones must win.
describe("support contact settings", () => {
  afterAll(async () => {
    await db.setting.deleteMany({ where: { key: { in: ["brand.supportPhone", "brand.supportEmail"] } } });
  });

  it("defaults to Max Travel's real phone and email", async () => {
    await db.setting.deleteMany({ where: { key: { in: ["brand.supportPhone", "brand.supportEmail"] } } });
    const s = await getSettings();
    expect(s["brand.supportPhone"]).toBe("+91 70950 18018");
    expect(s["brand.supportEmail"]).toBe(BRAND.email);
  });

  it("ignores the old placeholder values if they were saved", async () => {
    await db.setting.upsert({ where: { key: "brand.supportPhone" }, create: { key: "brand.supportPhone", value: "+91 80 4718 2200" }, update: { value: "+91 80 4718 2200" } });
    await db.setting.upsert({ where: { key: "brand.supportEmail" }, create: { key: "brand.supportEmail", value: "care@maxtravel.in" }, update: { value: "care@maxtravel.in" } });
    const s = await getSettings();
    expect(s["brand.supportPhone"]).toBe(BRAND.phone);
    expect(s["brand.supportEmail"]).toBe(BRAND.email);
  });

  it("still lets an admin set a different number", async () => {
    await db.setting.upsert({ where: { key: "brand.supportPhone" }, create: { key: "brand.supportPhone", value: "+91 90000 00000" }, update: { value: "+91 90000 00000" } });
    expect((await getSettings())["brand.supportPhone"]).toBe("+91 90000 00000");
  });
});
