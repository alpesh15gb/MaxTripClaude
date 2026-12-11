// CSV export of the bookings list. Honours the same filters as /admin/bookings.
import { currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { toDay } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/booking/types";
import { bookingFilters, bookingWhere } from "@/lib/admin/queries";
import { marginOf } from "@/lib/admin/constants";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  // Quote everything; neutralise spreadsheet formula injection.
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
};

export async function GET(req: Request) {
  const u = await currentUser();
  if (!u || u.role !== "ADMIN") return new Response("Unauthorized", { status: 401 });
  const sp = Object.fromEntries(new URL(req.url).searchParams);
  const where = bookingWhere(bookingFilters(sp));
  const rows = await db.booking.findMany({ where, orderBy: { createdAt: "desc" }, take: 20000, include: { company: { select: { name: true } } } });
  const head = [
    "Ref", "Status", "Product", "Channel", "Company", "Title", "Details", "Customer", "Email", "Phone", "Travel date", "Created",
    "Supplier", "Supplier ref", "PNR", "Supplier fare", "Markup", "Add-ons", "Convenience fee", "GST", "Discount", "Promo", "Total", "Margin", "Invoice",
  ];
  const lines = [head.map(cell).join(",")];
  for (const b of rows) {
    lines.push(
      [
        b.ref, STATUS_LABEL[b.status] ?? b.status, b.product, b.channel, b.company?.name, b.title, b.subtitle, b.contactName, b.contactEmail, b.contactPhone,
        b.travelDate ? toDay(b.travelDate) : "", b.createdAt.toISOString(), b.supplier, b.supplierRef, b.pnr,
        b.supplierFare, b.markup, b.addonsTotal, b.convenienceFee, b.gstOnFee, b.discount, b.promoCode, b.total, marginOf(b).toFixed(2), b.invoiceNo,
      ]
        .map(cell)
        .join(","),
    );
  }
  return new Response("﻿" + lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="maxtravel-bookings-${toDay(new Date())}.csv"`,
      "cache-control": "no-store",
    },
  });
}
