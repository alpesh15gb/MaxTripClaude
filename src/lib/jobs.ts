import "server-only";
import { db } from "@/lib/db";
import { alertDesk } from "@/lib/alerts";
import { money } from "@/lib/format";
import { recheckOpenPayments, recheckPendingBookings } from "@/lib/booking/service";
import { recheckGatewayRefunds } from "@/lib/booking/refunds";
import { envNumber } from "@/lib/env-number";
import { progressCancellations } from "@/lib/booking/cancellation";
import { supplierMode } from "@/lib/providers";
import { pruneFunnel } from "@/lib/funnel";
import { lockOldDetails } from "@/lib/lock-details";
import { checkWaitingChats } from "@/lib/livechat/service";
import { applyRetention } from "@/lib/retention";

// Background work while the server runs: paid bookings still waiting on the supplier, cancellations
// still with the airline, the TripJack wallet, and old sign-in codes. Started from instrumentation.ts.

const EVERY_MS = Math.max(30, envNumber("JOBS_EVERY_SECONDS", 300)) * 1000;
let lastWalletCheck = 0;

// Kept on globalThis: instrumentation and the app's routes are bundled apart, so a plain module
// variable would not be shared between the job loop and the pages that show its last run.
type RunInfo = { at?: Date; ok?: boolean; note?: string };
const g = globalThis as { __mtJobsLastRun?: RunInfo };
export const lastRun: RunInfo = (g.__mtJobsLastRun ??= {});

let running: Promise<RunInfo> | null = null;
/** One round of checks. A slow supplier can make a round take longer than the wait between them, so rounds never overlap. */
export function runJobsOnce() {
  return (running ??= runAll().finally(() => (running = null)));
}

async function runAll() {
  const notes: string[] = [];
  try {
    const r = await recheckOpenPayments();
    if (r.found) notes.push(`lost payments found ${r.found}`);
  } catch (e) {
    notes.push(`payment check error: ${(e as Error).message}`);
  }
  try {
    const r = await recheckGatewayRefunds();
    if (r.settled) notes.push(`refunds settled ${r.settled}`);
  } catch (e) {
    notes.push(`refund check error: ${(e as Error).message}`);
  }
  try {
    const r = await recheckPendingBookings();
    if (r.checked) notes.push(`pending ${r.checked} (confirmed ${r.confirmed}, failed ${r.failed})`);
  } catch (e) {
    notes.push(`recheck error: ${(e as Error).message}`);
  }
  try {
    const c = await progressCancellations();
    if (c.checked) notes.push(`cancellations ${c.checked} (settled ${c.done})`);
  } catch (e) {
    notes.push(`cancellation error: ${(e as Error).message}`);
  }
  try {
    const n = await checkWaitingChats();
    if (n) notes.push(`chats waiting ${n}`);
  } catch (e) {
    notes.push(`chat error: ${(e as Error).message}`);
  }
  if (supplierMode() === "TRIPJACK" && Date.now() - lastWalletCheck > 30 * 60_000) {
    lastWalletCheck = Date.now();
    await checkWallet().catch((e) => notes.push(`wallet error: ${(e as Error).message}`));
  }
  try {
    const r = await lockOldDetails();
    if (r.locked) notes.push(`passport details encrypted in ${r.locked} records`);
    if (r.unreadable) notes.push(`encryption error: ${r.unreadable} records need another key`);
  } catch (e) {
    notes.push(`encryption error: ${(e as Error).message}`);
  }
  try {
    const r = await applyRetention();
    if (r.ids) notes.push(`passport details removed from ${r.ids} old bookings`);
    if (r.enquiries) notes.push(`${r.enquiries} old enquiries deleted`);
    if (r.chats) notes.push(`${r.chats} old chats deleted`);
  } catch (e) {
    notes.push(`retention error: ${(e as Error).message}`);
  }
  const now = new Date();
  await Promise.allSettled([
    db.otpCode.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 24 * 3600_000) } } }),
    db.passwordReset.deleteMany({ where: { expiresAt: { lt: new Date(now.getTime() - 24 * 3600_000) } } }),
    pruneFunnel(),
    db.searchRoute.deleteMany({ where: { lastAt: { lt: new Date(now.getTime() - 60 * 86400_000) } } }),
    db.authThrottle.deleteMany({ where: { firstAt: { lt: new Date(now.getTime() - 24 * 3600_000) }, OR: [{ lockedUntil: null }, { lockedUntil: { lt: now } }] } }),
  ]);
  lastRun.at = now;
  lastRun.ok = !notes.some((n) => n.includes("error"));
  lastRun.note = notes.join("; ") || "nothing waiting";
  if (notes.length) console.log(`[jobs] ${lastRun.note}`);
  return lastRun;
}

async function checkWallet() {
  const { tripjackBalance } = await import("@/lib/providers/tripjack/balance");
  const r = await tripjackBalance();
  if (!r.ok) {
    await alertDesk("wallet-unknown", "We can't read the TripJack wallet", [`TripJack didn't tell us the wallet balance (${r.reason}).`, "Until it does, nobody is warned when the wallet runs low. Check the balance on TripJack."], { everyMinutes: 24 * 60 });
    return;
  }
  const floor = envNumber("WALLET_ALERT_BELOW", 25000);
  if (r.balance < floor) {
    await alertDesk("wallet-low", `TripJack wallet is low: ${money(r.balance)}`, [
      `The TripJack wallet has ${money(r.balance)}, below the alert level of ${money(floor)}.`,
      "Bookings fail when the wallet can't cover the fare. Top it up on TripJack.",
    ], { everyMinutes: 6 * 60 });
  }
}

export function startJobs() {
  const t = globalThis as { __mtJobs?: NodeJS.Timeout };
  if (t.__mtJobs || process.env.JOBS === "off") return;
  // First run a minute after start, so the server is warm; then every few minutes.
  setTimeout(() => void runJobsOnce(), 60_000).unref?.();
  t.__mtJobs = setInterval(() => void runJobsOnce(), EVERY_MS);
  t.__mtJobs.unref?.();
  console.log(`[jobs] background checks every ${Math.round(EVERY_MS / 1000)}s`);
}
