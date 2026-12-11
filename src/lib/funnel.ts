import "server-only";
import { cookies, headers } from "next/headers";
import { db } from "@/lib/db";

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
export const VISITOR_COOKIE = "mt_vid";

export async function visitorId() {
  return (await cookies()).get(VISITOR_COOKIE)?.value ?? null;
}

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
export async function track(t: TrackInput) {
  try {
    const vid = await visitorId();
    if (!vid) return null;
    const ua = (await headers()).get("user-agent") ?? "";
    const device = /mobile|android|iphone/i.test(ua) ? "Mobile" : "Desktop";
    const searchJson = t.search ? JSON.stringify(t.search) : undefined;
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

/** Mark a booking's journey as completed (called after payment, possibly from a webhook with no cookies). */
export async function completeJourney(bookingId: string) {
  await db.funnelSession.updateMany({ where: { bookingId }, data: { stage: "COMPLETED", completed: true } }).catch(() => null);
  const s = await db.funnelSession.findFirst({ where: { bookingId } });
  if (s) await db.funnelEvent.create({ data: { sessionId: s.id, stage: "COMPLETED", detail: "Payment received" } }).catch(() => null);
}
