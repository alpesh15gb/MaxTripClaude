// Health check for uptime monitors (UptimeRobot, Better Stack and the deploy script). Answers 200 when
// the app and its database respond, 503 otherwise. Shows no secrets and no customer data.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { lastRun } from "@/lib/jobs";

export const dynamic = "force-dynamic";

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
    dbMs: Date.now() - t0,
    jobs: lastRun.at ? { lastRun: lastRun.at.toISOString(), ok: lastRun.ok } : { lastRun: null },
    time: new Date().toISOString(),
  };
  return NextResponse.json(body, { status: database === "ok" ? 200 : 503, headers: { "Cache-Control": "no-store" } });
}
