// Max Travel's real business details, as listed on its Google Business profile (read 13 Dec 2026)
// and its own social posts. Keep this the one place these live; settings in the admin can still
// override the support phone and email at runtime.
//
// Not listed publicly, so deliberately left out until the owner supplies them:
// GSTIN, PAN, CIN and the registered legal name. Set SELLER_GSTIN, SELLER_PAN and
// SELLER_LEGAL_NAME in the environment to print them on invoices.

import { OFFER } from "@/lib/site/offer";

export const BRAND = {
  name: "Max Travel",
  phone: "+91 70950 18018",
  /** Second number, from the owner's own e-ticket (23 Dec 2026). */
  altPhone: "+91 98852 82828",
  /** Main customer support address, given by the owner (18 Dec 2026). */
  email: "cs@maxtravel.in",
  /** Second address the owner gave; shown beside the main one where there is room. */
  altEmail: "max@maxtravel.us",
  hours: "9 AM – 9 PM, all 7 days",
  hoursShort: "9 AM–9 PM daily",
  address: ["G-10, Golden Hawk Building, 1-8-208", "Beside SBI, Jogani, Ramgopalpet", "Secunderabad, Hyderabad, Telangana 500003"],
  /** The address as the owner words it on tickets: short in the heading, full at the foot. */
  ticketAddress: { short: "G-10, Golden Hawk, PG Road, Secunderabad 500003", full: "G-10, Ground Floor, Golden Hawk, Beside SBI Bank, PG Road, Secunderabad 500003" },
  city: "Secunderabad",
  state: "Telangana",
  stateCode: "36",
  mapsUrl: "https://www.google.com/maps/search/?api=1&query=Max+Travel+Golden+Hawk+Building+Ramgopalpet+Secunderabad",
  instagram: { handle: "@maxtravel.in", url: "https://www.instagram.com/maxtravel.in/" },
  /** Read from the Google listing on 13 Dec 2026. Update all three together. */
  rating: { value: 5.0, count: 27, source: "Google", asOf: "December 2026" },
  services: ["Flight booking", "Hotel reservations", "Holiday packages", "Bus tickets", ...(OFFER.visa ? ["Visa assistance"] : [])],
} as const;

/** Old values that may still be stored in the Setting table: demo details from before real ones were
 * added, and max@maxtravel.us, the support email default before cs@maxtravel.in became the main one
 * (the admin form saved whatever default it showed). */
export const LEGACY_PLACEHOLDERS = new Set(["+91 80 4718 2200", "care@maxtravel.in", "max@maxtravel.us"]);

/** The second address to show beside the support email, unless it is the same one. */
export const altEmailFor = (email: string) => (email.toLowerCase() === BRAND.altEmail ? null : BRAND.altEmail);

export const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;
