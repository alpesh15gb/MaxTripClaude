import { describe, expect, it } from "vitest";
import { hotelAbout, hotelPhotos, parseAttractions } from "@/lib/providers/tripjack/hotel-content";

const SAMPLE = JSON.stringify({
  amenities: "Take advantage of recreation opportunities including an indoor pool and a fitness center.",
  spoken_languages: "Hindi, English",
  rooms: "Make yourself at home in one of the 77 air-conditioned rooms.",
  onsite_payments: "Visa, Debit cards, Cash, American Express, Mastercard",
  dining: "Enjoy a meal at the restaurant.",
  business_amenities: "Featured amenities include a 24-hour business center.",
  location: "In the heart of Panaji, the hotel is within a 5-minute drive of Campal Gardens.",
  attractions:
    "Distances are displayed to the nearest 0.1 mile and kilometer. Miramar Beach - 0.1 km / 0.1 mi Goa Science Centre - 0.8 km / 0.5 mi Mandovi River - 1.4 km / 0.9 mi The nearest airports are:Dabolim Airport (GOI) - 28.7 km / 17.8 mi Goa (GOX-New Goa Intl.) - 38.7 km / 24 mi The preferred airport for Vivanta Goa is Dabolim Airport (GOI). ",
  headline: "Near Goa Science Centre",
});

describe("hotel description", () => {
  it("turns TripJack's JSON description into headed sections", () => {
    const a = hotelAbout(SAMPLE)!;
    expect(a.headline).toBe("Near Goa Science Centre");
    expect(a.sections.map((s) => s.title)).toEqual(["Location", "Rooms", "Food and drink", "Things to do here", "For work and events", "Languages spoken", "What the hotel accepts for extras"]);
    expect(a.attractions).toEqual([
      { name: "Miramar Beach", distance: "0.1 km" },
      { name: "Goa Science Centre", distance: "0.8 km" },
      { name: "Mandovi River", distance: "1.4 km" },
    ]);
    expect(a.airports).toEqual([
      { name: "Dabolim Airport (GOI)", distance: "28.7 km" },
      { name: "Goa (GOX-New Goa Intl.)", distance: "38.7 km" },
    ]);
    expect(a.airportNote).toMatch(/^The preferred airport .*\(GOI\)\.$/);
    expect(JSON.stringify(a)).not.toContain('"amenities":"Take');
  });

  it("leaves plain text and HTML alone", () => {
    expect(hotelAbout("A lovely hotel by the sea.")).toBeNull();
    expect(hotelAbout("{not json")).toBeNull();
    expect(hotelAbout(JSON.stringify({ Overview: "<p>Steps from the <b>beach</b>.</p>" }))!.sections[0]).toMatchObject({ title: "About", text: "Steps from the beach ." });
  });

  it("keeps attractions text that has no distances", () => {
    expect(parseAttractions("Close to the old town.").attractions).toEqual([]);
  });
});

describe("hotel photos", () => {
  it("lists every photo once, hero first, with a large image and a small thumbnail", () => {
    const p = hotelPhotos([
      { links: { "70px": { href: "https://i.example.com/a_t.jpg" }, "350px": { href: "https://i.example.com/a_b.jpg" }, "1000px": { href: "https://i.example.com/a_z.jpg" } }, caption: "Lobby" },
      { is_hero_image: true, links: { XXL: { href: "https://i.example.com/h.jpg" }, Medium: { href: "https://i.example.com/h_m.jpg" } } },
      { links: { "1000px": { href: "https://i.example.com/a_z.jpg" } } },
      { links: { XXL: { href: "http://insecure.example.com/x.jpg" } } },
      { url: "https://i.example.com/u.jpg" },
    ]);
    expect(p).toEqual([
      { url: "https://i.example.com/h.jpg", thumb: "https://i.example.com/h_m.jpg", caption: undefined },
      { url: "https://i.example.com/a_z.jpg", thumb: "https://i.example.com/a_b.jpg", caption: "Lobby" },
      { url: "https://i.example.com/u.jpg", thumb: "https://i.example.com/u.jpg", caption: undefined },
    ]);
  });
});

describe("supplier name on customer pages", () => {
  it("replaces TripJack with MaxTravel wording", async () => {
    const { forCustomer } = await import("@/lib/site/customer-text");
    expect(forCustomer("TripSafe by TripJack")).toBe("TripSafe by MaxTravel");
    expect(forCustomer("TripJack timed out")).toBe("Our booking partner timed out");
    expect(forCustomer("Please check with TripJack's hotels team.")).toBe("Please check with our booking partner team.");
    expect(forCustomer("No change here")).toBe("No change here");
    expect(forCustomer(null)).toBeNull();
  });
});

describe("room photos", () => {
  it("uses the room type's own photos by id, then by name, then matching hotel captions, then the main photo", async () => {
    const { contentRooms, roomPhotos } = await import("@/lib/providers/tripjack/hotel-content");
    const img = (n: string, caption?: string) => ({ links: { "1000px": { href: `https://i.example.com/${n}.jpg` }, "350px": { href: `https://i.example.com/${n}_s.jpg` } }, caption });
    const types = contentRooms({
      "201": { id: "201", name: "Superior Room", images: [img("sup1"), img("sup2")], area: { square_feet: 320 }, bed_groups: { a: { description: "1 King Bed" } } },
      "202": { id: "202", name: "Premium Superior King Room - Garden or City view", images: [img("prem")] },
      "203": { id: "203", name: "Family Suite", images: [] },
    });
    const gallery = [
      { url: "https://i.example.com/hero.jpg", thumb: "https://i.example.com/hero_s.jpg" },
      { url: "https://i.example.com/g1.jpg", thumb: "https://i.example.com/g1_s.jpg", caption: "Family Suite, 2 Bedrooms" },
      { url: "https://i.example.com/g2.jpg", thumb: "https://i.example.com/g2_s.jpg", caption: "Room" },
    ];
    const byId = roomPhotos({ roomIds: ["201"], name: "Something else" }, types, gallery);
    expect(byId.photos.map((p) => p.url)).toEqual(["https://i.example.com/sup1.jpg", "https://i.example.com/sup2.jpg"]);
    expect(byId.room).toMatchObject({ sizeSqft: 320, bed: "1 King Bed" });
    expect(roomPhotos({ roomIds: [], name: "Premium Superior King Room - Garden or City View" }, types, gallery).photos[0].url).toBe("https://i.example.com/prem.jpg");
    expect(roomPhotos({ roomIds: [], name: "Family Suite" }, types, gallery).photos[0].url).toBe("https://i.example.com/g1.jpg");
    expect(roomPhotos({ roomIds: [], name: "Executive Club" }, types, gallery).photos[0].url).toBe("https://i.example.com/g2.jpg");
    expect(roomPhotos({ roomIds: [], name: "Executive Club" }, [], gallery.slice(0, 1)).photos[0].url).toBe("https://i.example.com/hero.jpg");
  });
});
