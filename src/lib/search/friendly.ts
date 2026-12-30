import { forCustomer } from "@/lib/site/customer-text";
import { SupplierError } from "@/lib/providers/types";

// Our own SupplierError messages, written for shoppers. Anything else (a supplier's raw text, network
// and configuration errors) stays in the server log and the page shows a plain sentence.
const FRIENDLY = new Set(["WARMING", "NO_REVIEW_HASH", "ROOM_EXPIRED", "SEARCH_LIMIT", "PLACE_NOT_FOUND", "NOT_COVERED", "INS_8353", "AGES", "DESTINATION"]);

export function searchError(e: unknown, fallback: string) {
  if (e instanceof SupplierError && FRIENDLY.has(e.code)) return forCustomer(e.forShopper);
  console.error("[search]", (e as SupplierError)?.code ?? "", (e as Error)?.message ?? e);
  return fallback;
}
