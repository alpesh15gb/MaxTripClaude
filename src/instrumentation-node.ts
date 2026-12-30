// Node-only start-up work, loaded from instrumentation.ts (kept apart so the edge build never sees it).
export async function startNodeTasks() {
  // Refuse to start without a proper AUTH_SECRET, instead of serving pages anyone could sign in to.
  const { authSecret } = await import("./lib/secret");
  try {
    authSecret();
    (await import("./lib/traveller-crypto.mjs")).keyring(); // a DATA_ENCRYPTION_KEY that is too short
  } catch (e) {
    console.error(`\n[start-up] ${(e as Error).message}\nThe server is stopping.\n`);
    process.exit(1);
  }
  // Keys saved in admin Settings go over the environment before anything reads it.
  const { startKeyOverlay } = await import("./lib/api-keys/runtime");
  await startKeyOverlay();
  const { closedNotice, modeProblem, paymentMode } = await import("./lib/payments/real-money");
  const problem = modeProblem(paymentMode());
  if (problem) console.error(`[start-up] Checkout is closed. ${problem}`);
  else if (closedNotice()) console.warn(`[start-up] ${closedNotice()}`);
  if (process.env.SUPPLIER_MODE === "tripjack" && !process.env.TRIPJACK_API_KEY) console.error("[start-up] SUPPLIER_MODE is tripjack but TRIPJACK_API_KEY is missing, so searches and bookings will fail.");
  const { startJobs } = await import("./lib/jobs");
  startJobs();
  if (process.env.SUPPLIER_MODE !== "tripjack" || !process.env.TRIPJACK_API_KEY || process.env.SEARCH_WARMUP === "off") return;
  // A deploy's trial run (JOBS=off) sits beside the live site: both reading TripJack's lists at once gets us refused.
  if (process.env.JOBS === "off") return;
  const { startWarmup } = await import("./lib/search/warmup");
  startWarmup();
}
