// Runs once when the server starts (Next.js instrumentation hook).
// Live mode only: prepares TripJack hotel city data, and optionally keeps popular flight routes warm.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    if (process.env.SUPPLIER_MODE !== "tripjack" || !process.env.TRIPJACK_API_KEY || process.env.SEARCH_WARMUP === "off") return;
    const { startWarmup } = await import("./lib/search/warmup");
    startWarmup();
  }
}
