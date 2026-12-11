// Shared product navigation for the customer header and the mobile tab bar.
export const PRODUCTS = [
  { key: "flights", label: "Flights", href: "/flights" },
  { key: "hotels", label: "Hotels", href: "/hotels" },
  { key: "cabs", label: "Cabs", href: "/cabs" },
  { key: "insurance", label: "Insurance", href: "/insurance" },
] as const;
export type ProductKey = (typeof PRODUCTS)[number]["key"];
