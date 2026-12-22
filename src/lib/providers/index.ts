import "server-only";
import { mockFlights } from "./mock/flights";
import { mockHotels } from "./mock/hotels";
import { mockCabs } from "./mock/cabs-insurance";
import { tripjackCabs } from "./tripjack/cabs";
import { tripsafe } from "./tripsafe";
import { PLAN_IDS } from "./tripsafe/plans";
import { tripjackFlights } from "./tripjack/flights";
import { tripjackHotels } from "./tripjack/hotels";
import type { Amendable, CabProvider, FlightProvider, HotelProvider, InsuranceProvider } from "./types";

export type SupplierMode = "TRIPJACK" | "MOCK";
// Without its key, TripJack mode fails with a configuration error. It never turns into the sandbox,
// which would "confirm" and "cancel" real trips without asking anyone.
const live = () => process.env.SUPPLIER_MODE === "tripjack";

export const supplierMode = (): SupplierMode => (live() ? "TRIPJACK" : "MOCK");
export const flights = (): FlightProvider => (live() ? tripjackFlights : mockFlights);
export const hotels = (): HotelProvider => (live() ? tripjackHotels : mockHotels);
export const cabs = (): CabProvider => (live() ? tripjackCabs : mockCabs);
// TripSafe is TripJack's insurance; the adapter itself switches between sandbox and live issuance.
export const insurance = (): InsuranceProvider => tripsafe;

interface Stored {
  product: string;
  supplier: string;
  itinerary: string;
}

/**
 * The supplier a booking was made with, whatever the site uses now. Cabs and insurance used to be
 * stored as MOCK in every mode, so for those the saved quote tells which one it was.
 */
export function supplierOf(b: Stored): SupplierMode {
  if (b.supplier === "TRIPJACK") return "TRIPJACK";
  if (b.product !== "CAB" && b.product !== "INSURANCE") return "MOCK";
  try {
    const it = JSON.parse(b.itinerary) as { cab?: { id?: string; quote?: unknown }; plan?: { id?: string } };
    if (b.product === "CAB") return it.cab?.quote ? "TRIPJACK" : "MOCK";
    return it.plan?.id && !(PLAN_IDS as readonly string[]).includes(it.plan.id) ? "TRIPJACK" : "MOCK";
  } catch {
    return "MOCK";
  }
}

/** Status and cancellation calls for a stored booking, at the supplier that made it. Null for insurance. */
export function amendableFor(b: Stored): Amendable | null {
  const tj = supplierOf(b) === "TRIPJACK";
  if (b.product === "FLIGHT") return tj ? tripjackFlights : mockFlights;
  if (b.product === "HOTEL") return tj ? tripjackHotels : mockHotels;
  if (b.product === "CAB") return tj ? tripjackCabs : mockCabs;
  return null;
}

export * from "./types";
