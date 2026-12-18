// Node-only start-up work, loaded from instrumentation.ts (kept apart so the edge build never sees it).
export async function startNodeTasks() {
  // Keys saved in admin Settings go over the environment before anything reads it.
  const { startKeyOverlay } = await import("./lib/api-keys/runtime");
  await startKeyOverlay();
  const { startJobs } = await import("./lib/jobs");
  startJobs();
  if (process.env.SUPPLIER_MODE !== "tripjack" || !process.env.TRIPJACK_API_KEY || process.env.SEARCH_WARMUP === "off") return;
  const { startWarmup } = await import("./lib/search/warmup");
  startWarmup();
}
