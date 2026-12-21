import "server-only";
import type { Booking, Prisma, User } from "@prisma/client";
import { db } from "@/lib/db";
import { safeJson } from "@/lib/format";

export type CorpRole = "CORP_ADMIN" | "CORP_APPROVER" | "CORP_TRAVELLER";

export const ROLE_LABEL: Record<string, string> = {
  CORP_ADMIN: "Travel admin",
  CORP_APPROVER: "Approver",
  CORP_TRAVELLER: "Traveller",
};

export const PRODUCT_LABEL: Record<string, string> = { FLIGHT: "Flights", HOTEL: "Hotels", CAB: "Cabs", INSURANCE: "Insurance" };
export const PRODUCTS = ["FLIGHT", "HOTEL", "CAB", "INSURANCE"] as const;

export const isManager = (role: string) => role === "CORP_ADMIN" || role === "CORP_APPROVER";

/** Bookings this user may see inside their company (drafts are never shown). */
export function bookingScope(u: Pick<User, "id" | "role" | "companyId">): Prisma.BookingWhereInput {
  const base: Prisma.BookingWhereInput = { companyId: u.companyId!, status: { not: "DRAFT" } };
  if (isManager(u.role)) return base;
  return { ...base, OR: [{ userId: u.id }, { travellerUserId: u.id }] };
}

/**
 * Pending approvals this user may act on: admins see all, approvers only their direct reports. Nobody
 * sees trips they booked or are travelling on, because they can't approve those.
 */
export function approvalScope(u: Pick<User, "id" | "role" | "companyId">): Prisma.BookingWhereInput {
  const base: Prisma.BookingWhereInput = {
    companyId: u.companyId!,
    status: "PENDING_APPROVAL",
    AND: [{ OR: [{ userId: null }, { userId: { not: u.id } }] }, { OR: [{ travellerUserId: null }, { travellerUserId: { not: u.id } }] }],
  };
  if (u.role === "CORP_ADMIN") return base;
  if (u.role === "CORP_APPROVER") return { ...base, traveller: { approverId: u.id } };
  return { id: "__none__" };
}

export async function pendingApprovalCount(u: Pick<User, "id" | "role" | "companyId">) {
  if (!isManager(u.role)) return 0;
  return db.booking.count({ where: approvalScope(u) });
}

export function startOfMonth(d = new Date()) {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}
export function addMonths(d: Date, n: number) {
  return new Date(d.getFullYear(), d.getMonth() + n, 1);
}
export const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
export const monthLabel = (d: Date, long = false) => new Intl.DateTimeFormat("en-IN", { month: long ? "long" : "short", ...(long ? { year: "numeric" } : {}) }).format(d);

export const violationsOf = (b: Pick<Booking, "policyViolations">) => safeJson<string[]>(b.policyViolations, []);

/** Monthly totals of confirmed spend for the last `months` months (oldest first). */
export function spendByMonth(rows: { createdAt: Date; total: number; status: string }[], months: number, end = new Date()) {
  const start = addMonths(startOfMonth(end), -(months - 1));
  const buckets = Array.from({ length: months }, (_, i) => {
    const d = addMonths(start, i);
    return { key: monthKey(d), label: monthLabel(d), value: 0, count: 0 };
  });
  const idx = new Map(buckets.map((b, i) => [b.key, i]));
  for (const r of rows) {
    if (r.status !== "CONFIRMED") continue;
    const i = idx.get(monthKey(r.createdAt));
    if (i == null) continue;
    buckets[i].value += r.total;
    buckets[i].count += 1;
  }
  return buckets;
}

/** Share of decided bookings that were inside policy (null when there's nothing to measure). */
export function compliance(rows: Pick<Booking, "policyViolations" | "status">[]) {
  const decided = rows.filter((r) => ["CONFIRMED", "PENDING_APPROVAL", "REJECTED", "CANCELLED"].includes(r.status));
  if (!decided.length) return null;
  const inPolicy = decided.filter((r) => violationsOf(r).length === 0).length;
  return { pct: Math.round((inPolicy / decided.length) * 100), inPolicy, total: decided.length };
}

export function tempPassword(len = 10) {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(len);
  crypto.getRandomValues(bytes);
  let s = "";
  for (let i = 0; i < len; i++) s += chars[bytes[i] % chars.length];
  // Guarantee a digit and both cases so it reads as a strong temporary password.
  return s.slice(0, len - 3) + "Mx" + String(bytes[0] % 10);
}

/** Text that a spreadsheet would run as a formula gets a leading apostrophe; plain numbers stay numbers. */
export function csvCell(v: unknown) {
  const raw = v == null ? "" : String(v);
  const s = /^[=+\-@\t\r]/.test(raw) && !/^[+-]?\d+(\.\d+)?$/.test(raw) ? `'${raw}` : raw;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
export const csvRow = (cells: unknown[]) => cells.map(csvCell).join(",");

/** Department a booking is attributed to (traveller first, then booker). */
export function deptOf(b: { traveller?: Pick<User, "department"> | null; user?: Pick<User, "department"> | null }) {
  return b.traveller?.department || b.user?.department || "Unassigned";
}

export function travellerName(b: { traveller?: Pick<User, "name"> | null; user?: Pick<User, "name"> | null; contactName?: string | null }) {
  return b.traveller?.name || b.user?.name || b.contactName || "—";
}
