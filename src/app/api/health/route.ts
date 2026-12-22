// Health check for uptime monitors (UptimeRobot, Better Stack and the deploy script). Answers 200 when
// the app and its database respond, 503 otherwise. Shows no secrets and no customer data.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lastRun } from "@/lib/jobs";
import { modeProblem, paymentMode, supplierIsLive, testPayment } from "@/lib/payments/real-money";

export const dynamic = "force-dynamic";

/** For the deploy script: "open" sells real trips for real money, "test" neither, "closed" sells nothing. */
function checkout() {
  const m = paymentMode();
  if (modeProblem(m)) return "closed";
  return supplierIsLive() && !testPayment(m) ? "open" : "test";
}

export async function GET() {
  const t0 = Date.now();
  let database = "ok";
  try {
    await db.$queryRaw`SELECT 1`;
  } catch {
    database = "down";
  }
  const body = {
    status: database === "ok" ? "ok" : "down",
    database,
    checkout: checkout(),
    dbMs: Date.now() - t0,
    jobs: lastRun.at ? { lastRun: lastRun.at.toISOString(), ok: lastRun.ok } : { lastRun: null },
    time: new Date().toISOString(),
  };
  return NextResponse.json(body, { status: database === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
