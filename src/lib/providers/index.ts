import "server-only";
import { mockFlights } from "./mock/flights";
import { mockHotels } from "./mock/hotels";
import { mockCabs } from "./mock/cabs-insurance";
import { tripjackCabs } from "./tripjack/cabs";
import { tripsafe } from "./tripsafe";
import { tripjackFlights } from "./tripjack/flights";
import { tripjackHotels } from "./tripjack/hotels";
import type { CabProvider, FlightProvider, HotelProvider, InsuranceProvider } from "./types";

const live = () => process.env.SUPPLIER_MODE === "tripjack" && !!process.env.TRIPJACK_API_KEY;

export const supplierMode = () => (live() ? "TRIPJACK" : "MOCK");
export const flights = (): FlightProvider => (live() ? tripjackFlights : mockFlights);
export const hotels = (): HotelProvider => (live() ? tripjackHotels : mockHotels);
export const cabs = (): CabProvider => (live() ? tripjackCabs : mockCabs);
// TripSafe is TripJack's insurance; the adapter itself switches between sandbox and live issuance.
export const insurance = (): InsuranceProvider => tripsafe;

export * from "./types";
