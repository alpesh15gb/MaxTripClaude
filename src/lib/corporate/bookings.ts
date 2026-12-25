import { has } from "@/lib/contains";
import "server-only";
import type { Prisma, User } from "@prisma/client";
import { bookingScope, isManager } from "./data";

export const STATUS_FILTERS = ["CONFIRMED", "PENDING_APPROVAL", "PENDING_PAYMENT", "PAYMENT_FAILED", "CANCELLING", "CANCELLED", "REJECTED", "FAILED"] as const;

export interface BookingFilters {
  status?: string;
  product?: string;
  employee?: string;
  dept?: string;
  from?: string;
  to?: string;
  q?: string;
  policy?: string;
}

const day = (s?: string) => (s && /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : undefined);

export function readFilters(sp: Record<string, string | string[] | undefined>): BookingFilters {
  const g = (k: string) => {
    const v = sp[k];
    return (Array.isArray(v) ? v[0] : v)?.trim() || undefined;
  };
  return { status: g("status"), product: g("product"), employee: g("employee"), dept: g("dept"), from: day(g("from")), to: day(g("to")), q: g("q"), policy: g("policy") };
}

/** Prisma filter for the bookings list and its CSV export. Always scoped to the user's own company. */
export function bookingsWhere(u: Pick<User, "id" | "role" | "companyId">, f: BookingFilters): Prisma.BookingWhereInput {
  const and: Prisma.BookingWhereInput[] = [bookingScope(u)];
  if (f.status && (STATUS_FILTERS as readonly string[]).includes(f.status)) and.push({ status: f.status });
  if (f.product && ["FLIGHT", "HOTEL", "CAB", "INSURANCE"].includes(f.product)) and.push({ product: f.product });
  if (isManager(u.role)) {
    if (f.employee) and.push({ OR: [{ travellerUserId: f.employee }, { travellerUserId: null, userId: f.employee }] });
    if (f.dept) and.push({ OR: [{ traveller: { department: f.dept } }, { travellerUserId: null, user: { department: f.dept } }] });
  }
  if (f.from) and.push({ travelDate: { gte: new Date(f.from + "T00:00:00") } });
  if (f.to) and.push({ travelDate: { lt: new Date(new Date(f.to + "T00:00:00").getTime() + 86400000) } });
  if (f.policy === "out") and.push({ NOT: { policyViolations: "[]" } });
  if (f.policy === "in") and.push({ policyViolations: "[]" });
  if (f.q) and.push({ OR: [{ ref: { contains: f.q.toUpperCase() } }, { title: has(f.q) }, { pnr: { contains: f.q.toUpperCase() } }] });
  return { AND: and };
}

export function filterQuery(f: BookingFilters, extra: Record<string, string> = {}) {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...f, ...extra })) if (v) p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
}
