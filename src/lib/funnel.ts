import "server-only";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";
import { allowAddress } from "@/lib/rate-limit";
import { isVisitorId, VISITOR_COOKIE } from "@/lib/visitor-cookie";

// Tracks where each shopper is in the booking funnel so the admin can see where people drop off.
export const STAGES = ["SEARCH", "RESULTS", "SELECT", "TRAVELLERS", "PAYMENT", "COMPLETED"] as const;
export type Stage = (typeof STAGES)[number];
export const STAGE_LABEL: Record<Stage, string> = {
  SEARCH: "Searched",
  RESULTS: "Viewed results",
  SELECT: "Picked an option",
  TRAVELLERS: "Entered traveller details",
  PAYMENT: "Reached payment",
  COMPLETED: "Booked",
};
const rank = (s: string) => STAGES.indexOf(s as Stage);

/** This browser's visitor id. Anything we wouldn't have made ourselves counts as none. */
export async function visitorId() {
  const v = (await cookies()).get(VISITOR_COOKIE)?.value;
  return isVisitorId(v) ? v : null;
}

const cut = (s: string | null | undefined, max: number) => s?.slice(0, max);

interface TrackInput {
  product: string;
  stage: Stage;
  search?: unknown;
  searchLabel?: string;
  itemLabel?: string;
  itemPrice?: number;
  bookingId?: string;
  userId?: string | null;
  email?: string | null;
  phone?: string | null;
  name?: string | null;
  detail?: string;
}

/** Record a funnel step. Never throws: tracking must not break booking. */
export async function track(input: TrackInput) {
  try {
    const vid = await visitorId();
    if (!vid) return null;
    // Every view writes a row, so one address can only add so many.
    if (!(await allowAddress("track", 120, 10 * 60_000))) return null;
    const t: TrackInput = { ...input, searchLabel: cut(input.searchLabel, 200), itemLabel: cut(input.itemLabel, 300), detail: cut(input.detail, 300), name: cut(input.name, 100), email: cut(input.email, 120), phone: cut(input.phone, 25) };
    const ua = (await headers()).get("user-agent") ?? "";
    const device = /mobile|android|iphone/i.test(ua) ? "Mobile" : "Desktop";
    const json = t.search ? JSON.stringify(t.search) : undefined;
    const searchJson = json && json.length <= 4000 ? json : undefined;
    const prefix = `${vid}:${t.product}:`;
    let s = await db.funnelSession.findFirst({ where: { sid: { startsWith: prefix }, completed: false }, orderBy: { updatedAt: "desc" } });

    // A brand-new search after the shopper already picked something starts a fresh journey,
    // so the earlier one stays visible as an abandoned cart.
    const isNewJourney =
      !s || (t.stage === "SEARCH" && rank(s.stage) >= rank("SELECT")) || (t.stage === "SEARCH" && Date.now() - s.updatedAt.getTime() > 6 * 3600_000);

    if (isNewJourney) {
      s = await db.funnelSession.create({
        data: {
          sid: `${prefix}${Date.now()}`,
          product: t.product,
          stage: t.stage,
          search: searchJson ?? "{}",
          searchLabel: t.searchLabel,
          itemLabel: t.itemLabel,
          itemPrice: t.itemPrice,
          bookingId: t.bookingId,
          userId: t.userId ?? undefined,
          email: t.email ?? undefined,
          phone: t.phone ?? undefined,
          name: t.name ?? undefined,
          device,
          completed: t.stage === "COMPLETED",
        },
      });
    } else if (s) {
      const forward = rank(t.stage) >= rank(s.stage) || t.stage === "SEARCH" || t.stage === "RESULTS";
      s = await db.funnelSession.update({
        where: { id: s.id },
        data: {
          stage: forward ? t.stage : s.stage,
          ...(searchJson ? { search: searchJson } : {}),
          ...(t.searchLabel ? { searchLabel: t.searchLabel } : {}),
          ...(t.itemLabel ? { itemLabel: t.itemLabel } : {}),
          ...(t.itemPrice != null ? { itemPrice: t.itemPrice } : {}),
          ...(t.bookingId ? { bookingId: t.bookingId } : {}),
          ...(t.userId ? { userId: t.userId } : {}),
          ...(t.email ? { email: t.email } : {}),
          ...(t.phone ? { phone: t.phone } : {}),
          ...(t.name ? { name: t.name } : {}),
          completed: t.stage === "COMPLETED",
        },
      });
    }
    if (s) await db.funnelEvent.create({ data: { sessionId: s.id, stage: t.stage, detail: t.detail ?? t.itemLabel ?? t.searchLabel } });
    return s;
  } catch (e) {
    console.error("funnel track failed", e);
    return null;
  }
}

/** Old browsing history has no use and holds contact details: rows untouched for half a year go. */
export async function pruneFunnel(days = 180) {
  const old = { lt: new Date(Date.now() - days * 86400_000) };
  const ids = (await db.funnelSession.findMany({ where: { updatedAt: old }, select: { id: true }, take: 500 })).map((s) => s.id);
  if (!ids.length) return 0;
  await db.$transaction([db.funnelEvent.deleteMany({ where: { sessionId: { in: ids } } }), db.funnelSession.deleteMany({ where: { id: { in: ids } } })]);
  return ids.length;
}

/** Mark a booking's journey as completed (called after payment, possibly from a webhook with no cookies). */
export async function completeJourney(bookingId: string) {
  await db.funnelSession.updateMany({ where: { bookingId }, data: { stage: "COMPLETED", completed: true } }).catch(() => null);
  const s = await db.funnelSession.findFirst({ where: { bookingId } });
  if (s) await db.funnelEvent.create({ data: { sessionId: s.id, stage: "COMPLETED", detail: "Payment received" } }).catch(() => null);
}
