import { Suspense } from "react";
import { AlertTriangle, CalendarClock, Landmark, MailX, RefreshCw } from "lucide-react";
import { db } from "@/lib/db";
import { money, timeAgo } from "@/lib/format";
import { supplierMode } from "@/lib/providers";
import { emailEnabled, mailHealth } from "@/lib/email";
import { envNumber } from "@/lib/env-number";
import { lastRun } from "@/lib/jobs";
import { adminHref } from "@/lib/admin/path";

/** One line on the dashboard: TripJack wallet, background checks, and refunds that didn't go through. */
export function SystemStrip() {
  return (
    <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 rounded-2xl border border-ink-100 bg-white px-4 py-3 text-sm shadow-soft">
      <Suspense fallback={<span className="text-ink-400">TripJack wallet: checking…</span>}>
        <Wallet />
      </Suspense>
      <span className="inline-flex items-center gap-1.5 text-ink-600">
        <RefreshCw className="h-4 w-4 text-ink-400" />
        Background checks: {lastRun.at ? `${timeAgo(lastRun.at)}${lastRun.ok === false ? " (with errors, see server log)" : ""}` : "not run yet since the last restart"}
      </span>
      <Mail />
      <Suspense fallback={null}>
        <RefundIssues />
      </Suspense>
      <Suspense fallback={null}>
        <ChangeRequests />
      </Suspense>
    </div>
  );
}

/** Only shown when emails aren't going out: customers get tickets, links and refund news that way. */
function Mail() {
  const problem = !emailEnabled() ? "Email isn't set up, so no emails go out" : mailHealth.failedAt ? `The last email failed ${timeAgo(mailHealth.failedAt)}` : null;
  if (!problem) return null;
  return (
    <a href={adminHref("/admin/settings?section=contact")} title={mailHealth.reason} className="inline-flex items-center gap-1.5 font-semibold text-rose-600 hover:underline">
      <MailX className="h-4 w-4" /> {problem}
    </a>
  );
}

async function Wallet() {
  if (supplierMode() !== "TRIPJACK") return <span className="inline-flex items-center gap-1.5 text-ink-500"><Landmark className="h-4 w-4 text-ink-400" /> TripJack wallet: sample mode</span>;
  const { tripjackBalance } = await import("@/lib/providers/tripjack/balance");
  const r = await tripjackBalance();
  const floor = envNumber("WALLET_ALERT_BELOW", 25000);
  if (!r.ok) return <span className="inline-flex items-center gap-1.5 text-ink-500" title={r.reason}><Landmark className="h-4 w-4 text-ink-400" /> TripJack wallet: not available ({r.reason.slice(0, 90)})</span>;
  return (
    <span className={`inline-flex items-center gap-1.5 font-semibold ${r.balance < floor ? "text-rose-600" : "text-ink-800"}`}>
      <Landmark className="h-4 w-4" /> TripJack wallet: {money(r.balance)}{r.balance < floor ? ` (below ${money(floor)})` : ""}
    </span>
  );
}

async function RefundIssues() {
  const n = await db.payment.count({ where: { status: { in: ["SUCCESS", "CAPTURED_MISMATCH"] }, OR: [{ refundError: { not: null } }, { refundDue: { gt: 0 } }] } });
  if (!n) return null;
  return (
    <a href={adminHref("/admin/bookings?status=ATTENTION")} className="inline-flex items-center gap-1.5 font-semibold text-rose-600 hover:underline">
      <AlertTriangle className="h-4 w-4" /> {n} refund{n === 1 ? " needs" : "s need"} your attention
    </a>
  );
}

async function ChangeRequests() {
  const open = await db.changeRequest.findMany({ where: { status: "OPEN" }, orderBy: { createdAt: "asc" }, take: 1, select: { bookingId: true } });
  if (!open.length) return null;
  const n = await db.changeRequest.count({ where: { status: "OPEN" } });
  return (
    <a href={adminHref(`/admin/bookings/${open[0].bookingId}`)} className="inline-flex items-center gap-1.5 font-semibold text-amber-700 hover:underline">
      <CalendarClock className="h-4 w-4" /> {n} date change request{n === 1 ? "" : "s"} waiting
    </a>
  );
}
