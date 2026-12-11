import "server-only";
import { db } from "@/lib/db";
import { safeJson } from "@/lib/format";
import type { Itinerary } from "@/lib/booking/types";
import { compliance, deptOf, PRODUCTS, spendByMonth, travellerName, violationsOf } from "./data";
import { resolvePeriod } from "./period";

/** Company-wide travel report for a period. Only real booking numbers — nothing estimated. */
export async function companyReport(companyId: string, periodKey?: string | null) {
  const period = resolvePeriod(periodKey);
  const rows = await db.booking.findMany({
    where: { companyId, status: { not: "DRAFT" }, createdAt: { gte: period.from, lt: period.to } },
    include: { traveller: { select: { name: true, department: true, employeeCode: true } }, user: { select: { name: true, department: true } } },
  });
  const confirmed = rows.filter((b) => b.status === "CONFIRMED");
  const spend = confirmed.reduce((a, b) => a + b.total, 0);

  const byProduct = PRODUCTS.map((p) => {
    const list = confirmed.filter((b) => b.product === p);
    return { product: p, count: list.length, value: list.reduce((a, b) => a + b.total, 0) };
  });

  const group = (key: (b: (typeof confirmed)[number]) => string) => {
    const m = new Map<string, { label: string; value: number; count: number }>();
    for (const b of confirmed) {
      const k = key(b);
      const e = m.get(k) ?? { label: k, value: 0, count: 0 };
      e.value += b.total;
      e.count += 1;
      m.set(k, e);
    }
    return [...m.values()].sort((a, b) => b.value - a.value);
  };
  const byDept = group((b) => deptOf(b));
  const byEmployee = group((b) => travellerName(b)).slice(0, 10);
  const byMonth = spendByMonth(confirmed, period.months, new Date(period.to.getTime() - 1));

  const flightsList = confirmed.filter((b) => b.product === "FLIGHT");
  let flightPax = 0;
  for (const b of flightsList) {
    const it = safeJson<Itinerary | null>(b.itinerary, null);
    flightPax += it?.kind === "FLIGHT" ? Math.max(1, it.search.pax.adults + it.search.pax.children) : 1;
  }
  const flightSpend = flightsList.reduce((a, b) => a + b.total, 0);
  let hotelNights = 0;
  for (const b of confirmed.filter((x) => x.product === "HOTEL")) {
    const it = safeJson<Itinerary | null>(b.itinerary, null);
    if (it?.kind === "HOTEL") hotelNights += Math.max(1, it.nights) * Math.max(1, it.search.rooms.length);
    else if (b.travelDate && b.endDate) hotelNights += Math.max(1, Math.round((b.endDate.getTime() - b.travelDate.getTime()) / 86400000));
  }
  const reasons = new Map<string, number>();
  for (const b of rows) for (const v of violationsOf(b)) {
    const k = v.includes("ahead") ? "Booked too close to travel" : v.includes("cabin") ? "Cabin above policy" : v.includes("star") ? "Hotel star rating above policy" : v.includes("night") ? "Hotel rate above policy" : v.includes("cab") ? "Cab type not allowed" : v.includes("traveller") || v.includes("Fare") ? "Flight fare above policy" : "Other";
    reasons.set(k, (reasons.get(k) ?? 0) + 1);
  }

  return {
    period,
    spend,
    count: confirmed.length,
    travellers: new Set(confirmed.map((b) => b.travellerUserId ?? b.userId)).size,
    compliance: compliance(rows),
    byProduct,
    byDept,
    byEmployee,
    byMonth,
    flights: { count: flightsList.length, pax: flightPax, spend: flightSpend, avgPerTraveller: flightPax ? flightSpend / flightPax : 0 },
    hotelNights,
    hotelSpend: byProduct.find((p) => p.product === "HOTEL")!.value,
    reasons: [...reasons.entries()].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value),
    cancelled: rows.filter((b) => b.status === "CANCELLED").length,
    rejected: rows.filter((b) => b.status === "REJECTED").length,
  };
}
