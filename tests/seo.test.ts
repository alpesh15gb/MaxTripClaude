import { describe, expect, it } from "vitest";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { breadcrumbSchema, jsonLd, pageMetadata, travelAgencySchema, websiteSchema } from "@/lib/site/seo";
import { HOTEL_CITIES, cityPath, flightRouteFromHyderabad, parseCitySlug } from "@/lib/site/cities";
import { parseRouteSlug } from "@/lib/site/routes";
import { BRAND } from "@/lib/brand";
import { CITY_BY_CODE } from "@/lib/providers/mock/data";

const rules = () => {
  const r = robots().rules;
  return Array.isArray(r) ? r[0] : r;
};
const list = (v: string | string[] | undefined) => (v === undefined ? [] : Array.isArray(v) ? v : [v]);

// Google's rule: the longest matching pattern wins, and Allow wins a tie. "*" matches anything, "$" ends.
function crawlable(path: string): boolean {
  const toRe = (p: string) => new RegExp("^" + p.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$|\$$/, "$"));
  const r = rules();
  let best = { len: -1, allow: true };
  for (const [allow, pats] of [[true, list(r.allow)], [false, list(r.disallow)]] as const)
    for (const p of pats)
      if (toRe(p).test(path) && (p.length > best.len || (p.length === best.len && allow))) best = { len: p.length, allow };
  return best.allow;
}

describe("robots.txt and sitemap", () => {
  it("lets crawlers read the public pages and the business sign-up page, but not accounts or live searches", () => {
    expect(crawlable("/")).toBe(true);
    expect(crawlable("/flights/hyderabad-to-new-delhi")).toBe(true);
    expect(crawlable("/hotels/in/goa")).toBe(true);
    expect(crawlable("/corporate/register")).toBe(true);
    expect(crawlable("/corporate")).toBe(false);
    expect(crawlable("/corporate/bookings")).toBe(false);
    expect(crawlable("/checkout/abc")).toBe(false);
    expect(crawlable("/account")).toBe(false);
    expect(crawlable("/flights?from=HYD&to=DEL")).toBe(false);
    expect(robots().host).toBeUndefined();
    expect(robots().sitemap).toBe("https://maxtravel.in/sitemap.xml");
  });

  it("lists only pages crawlers may read, once each, with no made-up dates", () => {
    const urls = sitemap().map((u) => u.url);
    expect(new Set(urls).size).toBe(urls.length);
    for (const u of sitemap()) {
      const path = u.url.replace("https://maxtravel.in", "") || "/";
      expect(crawlable(path), path).toBe(true);
      expect(u.lastModified).toBeUndefined();
    }
    // Redirects stay out: /pricing goes to /fees, /corporate to the sign-in page.
    expect(urls).not.toContain("https://maxtravel.in/pricing");
    expect(urls).not.toContain("https://maxtravel.in/corporate");
    expect(urls).toContain("https://maxtravel.in/corporate/register");
  });

  it("lists every flight route and hotel city page, and each one opens", () => {
    const urls = sitemap().map((u) => u.url);
    const routes = urls.filter((u) => u.includes("/flights/"));
    const cities = urls.filter((u) => u.includes("/hotels/in/"));
    expect(routes.length).toBeGreaterThan(20);
    expect(cities.length).toBe(HOTEL_CITIES.length);
    for (const u of routes) expect(parseRouteSlug(u.split("/flights/")[1]), u).not.toBeNull();
    for (const u of cities) expect(parseCitySlug(u.split("/hotels/in/")[1]), u).not.toBeNull();
  });
});

describe("hotel city pages", () => {
  it("has one readable address per city that leads back to the city", () => {
    expect(cityPath("GOA")).toBe("/hotels/in/goa");
    expect(cityPath("DEL")).toBe("/hotels/in/new-delhi");
    for (const code of HOTEL_CITIES) expect(parseCitySlug(cityPath(code).split("/").pop()!)?.code).toBe(code);
    expect(parseCitySlug("atlantis")).toBeNull();
  });

  it("links to the flights from Hyderabad where the city has an airport", () => {
    expect(flightRouteFromHyderabad(CITY_BY_CODE.GOA)).toBe("/flights/hyderabad-to-goa");
    expect(flightRouteFromHyderabad(CITY_BY_CODE.HYD)).toBeNull();
  });
});

describe("page metadata", () => {
  it("gives a page its canonical address and share cards with a picture", () => {
    const m = pageMetadata({ title: "Hotels in Goa", description: "Compare hotels in Goa.", path: "/hotels/in/goa" });
    expect(m.alternates?.canonical).toBe("/hotels/in/goa");
    expect(m.openGraph).toMatchObject({ url: "/hotels/in/goa", title: "Hotels in Goa · MaxTravel", siteName: "MaxTravel", locale: "en_IN" });
    expect(JSON.stringify(m.openGraph)).toContain("/opengraph-image");
    expect(m.twitter).toMatchObject({ card: "summary_large_image", title: "Hotels in Goa · MaxTravel" });
  });

  it("keeps an absolute title as written", () => {
    const m = pageMetadata({ title: "MaxTravel · Flights", absoluteTitle: true, description: "x", path: "/" });
    expect(m.title).toEqual({ absolute: "MaxTravel · Flights" });
    expect(m.openGraph?.title).toBe("MaxTravel · Flights");
  });
});

describe("structured data", () => {
  it("describes the travel agency with the same name, address, phone and hours as its Google profile", () => {
    const org = travelAgencySchema();
    expect(org).toMatchObject({ "@type": "TravelAgency", name: BRAND.name, telephone: "+917095018018", url: "https://maxtravel.in/" });
    expect(org.address).toMatchObject({ addressLocality: "Secunderabad", postalCode: "500003", addressCountry: "IN" });
    expect(org.openingHoursSpecification[0]).toMatchObject({ opens: "09:00", closes: "21:00" });
    // Reviews on our own site about ourselves don't get stars in Google, so none are claimed here.
    expect(JSON.stringify(org)).not.toContain("aggregateRating");
    expect(websiteSchema().publisher["@id"]).toBe(org["@id"]);
  });

  it("only links a Google Business address it recognises", () => {
    const old = process.env.GOOGLE_BUSINESS_URL;
    process.env.GOOGLE_BUSINESS_URL = "https://evil.example/g";
    expect(travelAgencySchema().sameAs).toEqual([BRAND.instagram.url]);
    process.env.GOOGLE_BUSINESS_URL = "https://g.page/r/abc";
    expect(travelAgencySchema().sameAs).toContain("https://g.page/r/abc");
    process.env.GOOGLE_BUSINESS_URL = old;
  });

  it("numbers breadcrumbs from the home page and can't break out of its script tag", () => {
    const b = breadcrumbSchema([["Hotels", "/hotels"], ["Hotels in Goa", "/hotels/in/goa"]]);
    expect(b.itemListElement.map((i) => [i.position, i.item])).toEqual([[1, "https://maxtravel.in/"], [2, "https://maxtravel.in/hotels"], [3, "https://maxtravel.in/hotels/in/goa"]]);
    const out = jsonLd({ "@type": "Thing", name: "</script><script>alert(1)</script>" });
    expect(out).not.toContain("</script>");
    expect(JSON.parse(out)["@context"]).toBe("https://schema.org");
    expect(JSON.parse(jsonLd(travelAgencySchema(), websiteSchema()))["@graph"]).toHaveLength(2);
  });
});
