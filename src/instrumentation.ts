// Runs once when the server starts (Next.js instrumentation hook).
// Starts the background checks (pending bookings, cancellations, TripJack wallet). In live mode it also
// prepares TripJack hotel city data and optionally keeps popular flight routes warm.
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { startNodeTasks } = await import("./instrumentation-node");
    await startNodeTasks();
  }
}
