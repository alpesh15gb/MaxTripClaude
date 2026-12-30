import { pageOff } from "@/lib/site/offer";

// Shared product navigation for the customer header and the mobile tab bar.
const ALL_PRODUCTS = [
  { key: "flights", label: "Flights", href: "/flights" },
  { key: "hotels", label: "Hotels", href: "/hotels" },
  { key: "cabs", label: "Cabs", href: "/cabs" },
  { key: "insurance", label: "Insurance", href: "/insurance" },
] as const;
export type ProductKey = (typeof ALL_PRODUCTS)[number]["key"];
export const PRODUCTS = ALL_PRODUCTS.filter((p) => !pageOff(p.href));

// Services we arrange by hand: the page is an enquiry form and the travel desk calls back.
const ALL_ENQUIRIES = [
  { key: "tours", label: "Tour Packages", href: "/tours" },
  { key: "visa", label: "Visa", href: "/visa" },
] as const;
export const ENQUIRIES = ALL_ENQUIRIES.filter((p) => !pageOff(p.href));
