import { NextResponse, type NextRequest } from "next/server";
import { currentUser } from "@/lib/auth";
import { csvRow, PRODUCT_LABEL } from "@/lib/corporate/data";
import { companyReport } from "@/lib/corporate/reports";
import { toDay } from "@/lib/format";

export async function GET(req: NextRequest) {
  const user = await currentUser();
  if (!user || !["CORP_ADMIN", "CORP_APPROVER"].includes(user.role) || !user.companyId || user.company?.status !== "ACTIVE") {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const r = await companyReport(user.companyId, req.nextUrl.searchParams.get("period"));
  const out: string[] = [
    csvRow([`${user.company?.name} travel report`, r.period.label, `${toDay(r.period.from)} to ${toDay(new Date(r.period.to.getTime() - 86400000))}`]),
    "",
    csvRow(["Summary", "Value"]),
    csvRow(["Total confirmed spend (INR)", r.spend.toFixed(2)]),
    csvRow(["Confirmed bookings", r.count]),
    csvRow(["People who travelled", r.travellers]),
    csvRow(["Policy compliance %", r.compliance ? r.compliance.pct : ""]),
    csvRow(["Average flight fare per traveller (INR)", r.flights.pax ? r.flights.avgPerTraveller.toFixed(2) : ""]),
    csvRow(["Hotel room-nights", r.hotelNights]),
    "",
    csvRow(["Spend by product", "Bookings", "Spend (INR)"]),
    ...r.byProduct.map((p) => csvRow([PRODUCT_LABEL[p.product], p.count, p.value.toFixed(2)])),
    "",
    csvRow(["Spend by department", "Bookings", "Spend (INR)"]),
    ...r.byDept.map((d) => csvRow([d.label, d.count, d.value.toFixed(2)])),
    "",
    csvRow(["Top travellers", "Bookings", "Spend (INR)"]),
    ...r.byEmployee.map((d) => csvRow([d.label, d.count, d.value.toFixed(2)])),
    "",
    csvRow(["Spend by month", "Bookings", "Spend (INR)"]),
    ...r.byMonth.map((m) => csvRow([m.key, m.count, m.value.toFixed(2)])),
  ];
  return new NextResponse("﻿" + out.join("\r\n"), {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="travel-report-${r.period.key}-${toDay(new Date())}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
