// MaxTravel's one TripJack account: a single API key works for flights, hotels, cabs and TripSafe
// (TripJack confirmed this in Dec 2026), and one wallet user pays for cabs and TripSafe policies.

/** The TripJack API key for every product. */
export const tripjackKey = () => (process.env.TRIPJACK_API_KEY || "").trim();

/** TripJack wallet user id that cab bookings and TripSafe policies are paid from. */
export const tripjackPayUserId = () => (process.env.TRIPJACK_PAY_USER_ID || process.env.TRIPJACK_CABS_AGENT_ID || "").trim() || undefined;

/** Flights and TripSafe share this host. */
export const tripjackBase = () => (process.env.TRIPJACK_BASE_URL || "https://apitest.tripjack.com").replace(/\/+$/, "");
