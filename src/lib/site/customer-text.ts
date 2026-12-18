// Keeps our supplier's name out of what customers read. Supplier messages and stored notes can name it,
// so anything shown on customer pages passes through here. Staff screens show the original.

export function forCustomer(text: string): string;
export function forCustomer(text: string | null | undefined): string | null | undefined;
export function forCustomer(text: string | null | undefined) {
  if (!text) return text;
  return text
    .replace(/TripSafe\s+by\s+Trip\s?Jack/gi, "TripSafe by MaxTravel")
    .replace(/Trip\s?Jack(?:\s+Pvt\.?\s+Ltd\.?)?(?:['’]s)?\s+(?:cabs?|hotels?|flights?)\b/gi, "our booking partner")
    .replace(/(^|[.!?]\s+)Trip\s?Jack(?:['’]s)?\b/g, "$1Our booking partner")
    .replace(/Trip\s?Jack(?:\s+Pvt\.?\s+Ltd\.?)?(?:['’]s)?/gi, "our booking partner");
}
