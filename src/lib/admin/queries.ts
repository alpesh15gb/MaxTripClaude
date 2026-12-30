import "server-only";
import type { Prisma } from "@prisma/client";
import { cache } from "react";
import { has } from "@/lib/contains";
import { db } from "@/lib/db";
import { addDays, toDay } from "@/lib/format";
import { STAGES, stageRank, marginOf } from "./constants";

export type SP = Record<string, string | string[] | undefined>;
export const sp1 = (sp: SP, k: string) => {
  const v = sp[k];
  return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
};

export const PAGE_SIZE = 20;
export function pageOf(sp: SP) {
  const n = Number(sp1(sp, "page") ?? 1);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 1;
}

export function rangeDays(sp: SP, allowed = [7, 30, 90], d = 30) {
  const n = Number(sp1(sp, "range"));
  return allowed.includes(n) ? n : d;
}

export function startOfDay(d = new Date()) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

const isDay = (s?: string) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s);

/* ---------------- Bookings filters (shared by list + CSV export) ---------------- */

export interface BookingFilters {
  status?: string;
  product?: string;
  channel?: string;
  from?: string;
  to?: string;
  q?: string;
  customer?: string;
  company?: string;
}

export function bookingFilters(sp: SP): BookingFilters {
  return {
    status: sp1(sp, "status"),
    product: sp1(sp, "product"),
    channel: sp1(sp, "channel"),
    from: sp1(sp, "from"),
    to: sp1(sp, "to"),
    q: sp1(sp, "q"),
    customer: sp1(sp, "customer"),
    company: sp1(sp, "company"),
  };
}

/** Money that arrived and didn't go where it should, whatever the booking's own status says. */
const MONEY_STUCK: Prisma.BookingWhereInput = { payments: { some: { status: { in: ["SUCCESS", "CAPTURED_MISMATCH"] }, OR: [{ refundError: { not: null } }, { refundDue: { gt: 0 } }, { status: "CAPTURED_MISMATCH" }] } } };

/** Bookings someone has to look at. A payment page that was simply closed isn't one: nothing was paid. */
export const needsAttention = (): Prisma.BookingWhereInput => ({
  OR: [
    { status: "FAILED", createdAt: { gte: addDays(new Date(), -30) }, refundVerifiedAt: null },
    { status: "PENDING_PAYMENT", updatedAt: { lt: new Date(Date.now() - 30 * 60_000) }, payments: { some: { status: "SUCCESS" } } },
    { status: "CANCELLING" },
    MONEY_STUCK,
  ],
});

export function bookingWhere(f: BookingFilters): Prisma.BookingWhereInput {
  const and: Prisma.BookingWhereInput[] = [];
  if (f.status === "ATTENTION") and.push(needsAttention());
  else if (f.status) and.push({ status: f.status });
  else and.push({ status: { not: "DRAFT" } });
  if (f.product) and.push({ product: f.product });
  if (f.channel) and.push({ channel: f.channel });
  if (f.customer) and.push({ userId: f.customer });
  if (f.company) and.push({ companyId: f.company });
  if (isDay(f.from)) and.push({ createdAt: { gte: new Date(`${f.from}T00:00:00`) } });
  if (isDay(f.to)) and.push({ createdAt: { lt: addDays(new Date(`${f.to}T00:00:00`), 1) } });
  if (f.q) {
    const q = f.q;
    const digits = q.replace(/\D/g, "");
    and.push({
      OR: [
        { ref: has(q.toUpperCase()) },
        { pnr: has(q.toUpperCase()) },
        { supplierRef: has(q) },
        { contactEmail: has(q.toLowerCase()) },
        { contactName: has(q) },
        { title: has(q) },
        ...(digits.length >= 4 ? [{ contactPhone: { contains: digits } }] : []),
        { user: { is: { email: has(q.toLowerCase()) } } },
        { user: { is: { name: has(q) } } },
        { company: { is: { name: has(q) } } },
        { ticketNumbers: has(q) },
      ],
    });
  }
  return { AND: and };
}

/* ---------------- Sidebar counts ---------------- */

export const navCounts = cache(async () => {
  const today = startOfDay();
  const [pendingCompanies, abandonedToday, attention, pendingApproval, newEnquiries, waitingChats] = await Promise.all([
    db.company.count({ where: { status: "PENDING" } }),
    db.funnelSession.count({ where: { completed: false, updatedAt: { gte: today }, stage: { in: ["SELECT", "TRAVELLERS", "PAYMENT"] } } }),
    db.booking.count({ where: needsAttention() }),
    db.booking.count({ where: { status: "PENDING_APPROVAL" } }),
    db.enquiry.count({ where: { status: "NEW" } }),
    db.chatConversation.count({ where: { OR: [{ status: "WAITING" }, { status: "HUMAN", unread: { gt: 0 } }] } }),
  ]);
  return { pendingCompanies, abandonedToday, attention, pendingApproval, newEnquiries, waitingChats };
});

/* ---------------- Dashboard ---------------- */

type MiniBooking = { product: string; status: string; total: number; markup: number; convenienceFee: number; discount: number; createdAt: Date };

/** Journeys counted by the database per stage, so the work doesn't grow with the number of visitors. */
export interface StageCount { stage: string; completed: boolean; n: number; value: number }
export async function journeyCounts(where: Prisma.FunnelSessionWhereInput): Promise<StageCount[]> {
  const rows = await db.funnelSession.groupBy({ by: ["stage", "completed"], where, _count: { _all: true }, _sum: { itemPrice: true } });
  return rows.map((r) => ({ stage: r.stage, completed: r.completed, n: r._count._all, value: r._sum.itemPrice ?? 0 }));
}
export const sumOf = (rows: StageCount[], pick: (r: StageCount) => boolean = () => true) => rows.reduce((a, r) => a + (pick(r) ? r.n : 0), 0);
/** How many journeys got at least this far, for each stage. */
export const funnelOf = (rows: StageCount[]) => STAGES.map((stage) => ({ stage, count: sumOf(rows, (r) => (stage === "COMPLETED" ? r.completed : r.completed || stageRank(r.stage) >= stageRank(stage))) }));

function kpis(bookings: MiniBooking[], sessions: StageCount[]) {
  const confirmed = bookings.filter((b) => b.status === "CONFIRMED");
  const gbv = confirmed.reduce((a, b) => a + b.total, 0);
  const margin = confirmed.reduce((a, b) => a + marginOf(b), 0);
  const total = sumOf(sessions);
  const completed = sumOf(sessions, (s) => s.completed);
  const abandoned = sessions.filter((s) => !s.completed && stageRank(s.stage) >= stageRank("SELECT"));
  return {
    gbv,
    margin,
    count: confirmed.length,
    conversion: total ? (completed / total) * 100 : 0,
    abandonedValue: abandoned.reduce((a, s) => a + s.value, 0),
    abandonedCount: sumOf(abandoned),
    aov: confirmed.length ? gbv / confirmed.length : 0,
  };
}

export async function dashboardData(days: number) {
  const now = new Date();
  const start = startOfDay(addDays(now, -(days - 1)));
  const prevStart = addDays(start, -days);
  const sel = { product: true, status: true, total: true, markup: true, convenienceFee: true, discount: true, createdAt: true, title: true, subtitle: true } as const;
  const [bookings, prevBookings, sessions, prevSessions] = await Promise.all([
    db.booking.findMany({ where: { createdAt: { gte: start }, status: { not: "DRAFT" } }, select: sel }),
    db.booking.findMany({ where: { createdAt: { gte: prevStart, lt: start }, status: { not: "DRAFT" } }, select: sel }),
    journeyCounts({ startedAt: { gte: start } }),
    journeyCounts({ startedAt: { gte: prevStart, lt: start } }),
  ]);

  const cur = kpis(bookings, sessions);
  const prev = kpis(prevBookings, prevSessions);

  // Daily series
  const series: { day: string; gbv: number; margin: number; count: number }[] = [];
  const idx = new Map<string, number>();
  for (let i = 0; i < days; i++) {
    const d = toDay(addDays(start, i));
    idx.set(d, series.length);
    series.push({ day: d, gbv: 0, margin: 0, count: 0 });
  }
  const confirmed = bookings.filter((b) => b.status === "CONFIRMED");
  for (const b of confirmed) {
    const i = idx.get(toDay(b.createdAt));
    if (i == null) continue;
    series[i].gbv += b.total;
    series[i].margin += marginOf(b);
    series[i].count += 1;
  }

  // Product mix (by GBV of confirmed)
  const mix = ["FLIGHT", "HOTEL", "CAB", "INSURANCE"].map((p) => {
    const list = confirmed.filter((b) => b.product === p);
    return { product: p, value: list.reduce((a, b) => a + b.total, 0), count: list.length, margin: list.reduce((a, b) => a + marginOf(b), 0) };
  });

  // Funnel
  const funnel = funnelOf(sessions);

  // Top routes & cities
  const routeMap = new Map<string, { label: string; count: number; value: number }>();
  const cityMap = new Map<string, { label: string; count: number; value: number }>();
  for (const b of confirmed) {
    if (b.product === "FLIGHT") {
      const k = b.title;
      const r = routeMap.get(k) ?? { label: k, count: 0, value: 0 };
      r.count++;
      r.value += b.total;
      routeMap.set(k, r);
    } else if (b.product === "HOTEL") {
      const k = (b.subtitle ?? "").split(" · ")[0] || "Other";
      const r = cityMap.get(k) ?? { label: k, count: 0, value: 0 };
      r.count++;
      r.value += b.total;
      cityMap.set(k, r);
    }
  }
  const top = (m: Map<string, { label: string; count: number; value: number }>) => [...m.values()].sort((a, b) => b.value - a.value).slice(0, 5);

  return { start, cur, prev, series, mix, funnel, topRoutes: top(routeMap), topCities: top(cityMap) };
}

export async function attentionItems() {
  const [failed, stuck, companies, approvals, refunds] = await Promise.all([
    db.booking.findMany({
      where: { status: "FAILED", createdAt: { gte: addDays(new Date(), -30) }, refundVerifiedAt: null },
      orderBy: { createdAt: "desc" },
      take: 5,
      include: { payments: { select: { status: true, amount: true } } },
    }),
    db.booking.findMany({ where: { status: "PENDING_PAYMENT", updatedAt: { lt: new Date(Date.now() - 30 * 60_000) }, payments: { some: { status: "SUCCESS" } } }, orderBy: { updatedAt: "asc" }, take: 5 }),
    db.company.findMany({ where: { status: "PENDING" }, orderBy: { createdAt: "desc" }, take: 5 }),
    db.booking.count({ where: { status: "PENDING_APPROVAL" } }),
    db.booking.findMany({ where: { AND: [MONEY_STUCK, { status: { not: "FAILED" } }] }, orderBy: { updatedAt: "desc" }, take: 5 }),
  ]);
  return { failed, stuck, companies, approvals, refunds };
}

/* ---------------- Funnels ---------------- */

export function funnelWhere(sp: SP, extra: Prisma.FunnelSessionWhereInput = {}): Prisma.FunnelSessionWhereInput {
  const product = sp1(sp, "product");
  const stage = sp1(sp, "stage");
  const contact = sp1(sp, "contact");
  const days = rangeDays(sp, [1, 7, 30, 90], 30);
  const and: Prisma.FunnelSessionWhereInput[] = [{ startedAt: { gte: startOfDay(addDays(new Date(), -(days - 1))) } }, extra];
  if (product) and.push({ product });
  if (stage) and.push({ stage });
  if (contact === "yes") and.push({ OR: [{ email: { not: null } }, { phone: { not: null } }] });
  if (contact === "no") and.push({ email: null, phone: null });
  return { AND: and };
}
