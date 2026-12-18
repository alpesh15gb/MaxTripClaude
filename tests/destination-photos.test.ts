import { describe, expect, it } from "vitest";
import { DESTINATION_PHOTOS, photoSrcSet, photoWidth, unsplashUrl } from "@/lib/site/destination-photos";
import { CITIES } from "@/lib/providers/mock/data";

describe("destination photos", () => {
  it("has a real photo for every popular destination", () => {
    for (const c of CITIES.filter((x) => x.popular)) expect(DESTINATION_PHOTOS[c.code], c.name).toBeTruthy();
  });

  it("asks Unsplash for a 4:3 WebP at the given width", () => {
    const u = new URL(unsplashUrl("photo-1524230507669-5ff97982bb5e", 800));
    expect(u.host).toBe("images.unsplash.com");
    expect(u.searchParams.get("fm")).toBe("webp");
    expect(u.searchParams.get("w")).toBe("800");
    expect(u.searchParams.get("h")).toBe("600");
  });

  it("rounds a requested width up to a served size", () => {
    expect(photoWidth(300)).toBe(480);
    expect(photoWidth("801")).toBe(1280);
    expect(photoWidth(5000)).toBe(1280);
    expect(photoWidth("junk")).toBe(1280);
  });

  it("builds a srcset only for cities with a photo", () => {
    expect(photoSrcSet("JAI")).toContain("/destination-photo/JAI?w=480 480w");
    expect(photoSrcSet("XXX")).toBeUndefined();
  });
});
