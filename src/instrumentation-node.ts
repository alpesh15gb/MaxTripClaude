// Node-only start-up work, loaded from instrumentation.ts (kept apart so the edge build never sees it).
export async function startNodeTasks() {
  // Refuse to start without a proper AUTH_SECRET, instead of serving pages anyone could sign in to.
  const { authSecret } = await import("./lib/secret");
  try {
    authSecret();
  } catch (e) {
    console.error(`\n[start-up] ${(e as Error).message}\nThe server is stopping.\n`);
    process.exit(1);
  }
  // Keys saved in admin Settings go over the environment before anything reads it.
  const { startKeyOverlay } = await import("./lib/api-keys/runtime");
  await startKeyOverlay();
  const { startJobs } = await import("./lib/jobs");
  startJobs();
  if (process.env.SUPPLIER_MODE !== "tripjack" || !process.env.TRIPJACK_API_KEY || process.env.SEARCH_WARMUP === "off") return;
  const { startWarmup } = await import("./lib/search/warmup");
  startWarmup();
}
