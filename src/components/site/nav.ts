// Shared product navigation for the customer header and the mobile tab bar.
export const PRODUCTS = [
  { key: "flights", label: "Flights", href: "/flights" },
  { key: "hotels", label: "Hotels", href: "/hotels" },
  { key: "cabs", label: "Cabs", href: "/cabs" },
  { key: "insurance", label: "Insurance", href: "/insurance" },
] as const;
export type ProductKey = (typeof PRODUCTS)[number]["key"];

// Services we arrange by hand: the page is an enquiry form and the travel desk calls back.
export const ENQUIRIES = [
  { key: "tours", label: "Tour Packages", href: "/tours" },
  { key: "visa", label: "Visa", href: "/visa" },
] as const;
