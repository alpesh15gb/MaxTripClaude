import { NextResponse, type NextRequest } from "next/server";
import { currentUser, CORP_ROLES, type Role } from "@/lib/auth";
import { db } from "@/lib/db";
import { csvRow, deptOf, PRODUCT_LABEL, travellerName, violationsOf } from "@/lib/corporate/data";
import { bookingsWhere, readFilters } from "@/lib/corporate/bookings";
import { STATUS_LABEL } from "@/lib/booking/types";
import { customerPrice } from "@/lib/booking/customer-price";
import { toDay } from "@/lib/format";

export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || !CORP_ROLES.includes(user.role as Role) || !user.companyId || user.company?.status !== "ACTIVE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const f = readFilters(Object.fromEntries(req.nextUrl.searchParams));
  const rows = await db.booking.findMany({ where: bookingsWhere(user, f), include: { traveller: true, user: true }, orderBy: { createdAt: "desc" }, take: 5000 });
  const lines = [
    csvRow(["Booking ref", "Booked on", "Product", "Trip", "Details", "Travel date", "End date", "Traveller", "Employee code", "Department", "Cost centre", "Booked by", "Status", "PNR / confirmation", "Fare", "Service fee", "GST on fee", "Discount", "Total (INR)", "Invoice no.", "In policy", "Policy notes"]),
    ...rows.map((b) => {
      const p = customerPrice(b);
      return csvRow([
        b.ref,
        toDay(b.createdAt),
        PRODUCT_LABEL[b.product] ?? b.product,
        b.title,
        b.subtitle,
        b.travelDate ? toDay(b.travelDate) : "",
        b.endDate ? toDay(b.endDate) : "",
        travellerName(b),
        b.traveller?.employeeCode ?? b.user?.employeeCode ?? "",
        deptOf(b),
        b.traveller?.costCenter ?? b.user?.costCenter ?? "",
        b.user?.name ?? b.contactName ?? "",
        STATUS_LABEL[b.status] ?? b.status,
        b.pnr ?? "",
        (p.fare + p.addonsTotal + p.insuranceTotal).toFixed(2),
        p.convenienceFee.toFixed(2),
        p.gstOnFee.toFixed(2),
        p.discount.toFixed(2),
        b.total.toFixed(2),
        b.invoiceNo ?? "",
        violationsOf(b).length ? "No" : "Yes",
        violationsOf(b).join(" | "),
      ]);
    }),
  ];
  const slug = (user.company?.name ?? "company").toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return new NextResponse("﻿" + lines.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${slug}-bookings-${toDay(new Date())}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
