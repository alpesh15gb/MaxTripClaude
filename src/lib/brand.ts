// Max Travel's real business details, as listed on its Google Business profile (read 13 Dec 2026)
// and its own social posts. Keep this the one place these live; settings in the admin can still
// override the support phone and email at runtime.
//
// Not listed publicly, so deliberately left out until the owner supplies them:
// GSTIN, PAN, CIN and the registered legal name. Set SELLER_GSTIN, SELLER_PAN and
// SELLER_LEGAL_NAME in the environment to print them on invoices.

export const BRAND = {
  name: "Max Travel",
  phone: "+91 70950 18018",
  /** From Max Travel's own Facebook post; not shown on the Google listing. */
  email: "max@maxtravel.us",
  hours: "9 AM – 9 PM, all 7 days",
  hoursShort: "9 AM–9 PM daily",
  address: ["G-10, Golden Hawk Building, 1-8-208", "Beside SBI, Jogani, Ramgopalpet", "Secunderabad, Hyderabad, Telangana 500003"],
  city: "Secunderabad",
  state: "Telangana",
  stateCode: "36",
  mapsUrl: "https://www.google.com/maps/search/?api=1&query=Max+Travel+Golden+Hawk+Building+Ramgopalpet+Secunderabad",
  instagram: { handle: "@maxtravel.in", url: "https://www.instagram.com/maxtravel.in/" },
  rating: { value: 5.0, count: 27, source: "Google" },
  services: ["Flight booking", "Hotel reservations", "Holiday packages", "Bus tickets", "Visa assistance"],
} as const;

/** Old demo values that may still be stored in the Setting table from before real details were added. */
export const LEGACY_PLACEHOLDERS = new Set(["+91 80 4718 2200", "care@maxtravel.in"]);

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
