import { searchFlights } from "@/lib/search/flights";
import type { FlightSearch } from "@/lib/providers";

/** Searches the way the results page does, so the fares can be booked afterwards. */
export const searchedFlights = async (q: FlightSearch) => (await searchFlights(q)).value;
