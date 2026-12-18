import { forCustomer } from "@/lib/site/customer-text";
import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Car, ChevronRight, Hotel, Luggage, Plane, Receipt, ShieldCheck } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { requireCorporate } from "@/lib/auth";
import { db } from "@/lib/db";
import { violationsOf } from "@/lib/corporate/data";
import { cn, fmtDate, money } from "@/lib/format";
import { Card, EmptyState } from "@/components/ui";
import { PageHeader, StatusBadge, Tabs } from "@/components/corporate/ui";

export const metadata: Metadata = { title: "My trips" };

const PRODUCT_ICON = { FLIGHT: Plane, HOTEL: Hotel, CAB: Car, INSURANCE: ShieldCheck } as const;
const PRODUCT_TONE = { FLIGHT: "bg-brand-50 text-brand-600", HOTEL: "bg-accent-50 text-accent-600", CAB: "bg-emerald-50 text-emerald-600", INSURANCE: "bg-sky-50 text-sky-600" } as const;

export default async function TripsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireCorporate();
  const tab = sp.tab === "past" ? "past" : sp.tab === "other" ? "other" : "upcoming";
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const mine: Prisma.BookingWhereInput = { companyId: user.companyId!, status: { not: "DRAFT" }, OR: [{ travellerUserId: user.id }, { userId: user.id }] };
  const where: Record<string, Prisma.BookingWhereInput> = {
    upcoming: { AND: [mine, { status: { in: ["CONFIRMED", "PENDING_APPROVAL", "PENDING_PAYMENT", "CANCELLING"] } }, { OR: [{ travelDate: { gte: today } }, { travelDate: null }] }] },
    past: { AND: [mine, { status: "CONFIRMED" }, { travelDate: { lt: today } }] },
    other: { AND: [mine, { status: { in: ["CANCELLED", "REJECTED", "FAILED", "PAYMENT_FAILED"] } }] },
  };
  const [counts, rows] = await Promise.all([
    Promise.all(["upcoming", "past", "other"].map((k) => db.booking.count({ where: where[k] }))),
    db.booking.findMany({ where: where[tab], include: { traveller: true, approvedBy: true }, orderBy: { travelDate: tab === "upcoming" ? "asc" : "desc" }, take: 60 }),
  ]);

  return (
    <div className="mx-auto max-w-4xl animate-fade-up">
      <PageHeader
        title="My trips"
        sub="Trips you're travelling on or booked yourself."
        action={
          <Link href="/flights" className="inline-flex h-11 items-center rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white shadow-glow hover:bg-brand-700">
            Book a trip
          </Link>
        }
      />
      <Tabs
        active={tab}
        tabs={[
          { key: "upcoming", label: "Upcoming", href: "/corporate/trips", count: counts[0] },
          { key: "past", label: "Past", href: "/corporate/trips?tab=past", count: counts[1] },
          { key: "other", label: "Cancelled & declined", href: "/corporate/trips?tab=other", count: counts[2] },
        ]}
      />
      {rows.length ? (
        <ul className="space-y-3">
          {rows.map((b) => {
            const Icon = PRODUCT_ICON[b.product as keyof typeof PRODUCT_ICON] ?? Plane;
            const v = violationsOf(b);
            const forOther = b.travellerUserId && b.travellerUserId !== user.id;
            return (
              <li key={b.id}>
                <Card className="transition hover:border-brand-200 hover:shadow-lift">
                  <Link href={`/booking/${b.id}`} className="flex items-center gap-4 p-4 sm:p-5">
                    <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", PRODUCT_TONE[b.product as keyof typeof PRODUCT_TONE] ?? "bg-ink-100 text-ink-600")}>
                      <Icon className="h-6 w-6" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="truncate font-bold text-ink-900">{b.title}</p>
                        <StatusBadge status={b.status} />
                      </div>
                      <p className="mt-0.5 truncate text-sm text-ink-500">{b.subtitle}</p>
                      <p className="mt-1 text-xs text-ink-500">
                        {b.travelDate ? fmtDate(b.travelDate, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "—"} · Ref {b.ref}
                        {b.pnr ? ` · PNR ${b.pnr}` : ""}
                        {forOther ? ` · for ${b.traveller?.name}` : ""}
                      </p>
                      {b.status === "PENDING_APPROVAL" && v[0] && (
                        <p className="mt-1.5 flex items-center gap-1.5 text-xs font-medium text-amber-700">
                          <AlertTriangle className="h-3.5 w-3.5" /> Waiting for your approver: {v[0]}
                        </p>
                      )}
                      {b.status === "REJECTED" && (
                        <p className="mt-1.5 text-xs font-medium text-rose-700">
                          Declined{b.approvedBy ? ` by ${b.approvedBy.name}` : ""}
                          {b.failureReason && b.failureReason !== "Rejected by approver" ? `: “${forCustomer(b.failureReason)}”` : ""}
                        </p>
                      )}
                    </div>
                    <div className="hidden shrink-0 text-right sm:block">
                      <p className="font-extrabold text-ink-900 tabular">{money(b.total)}</p>
                      <p className="text-xs text-ink-500">Billed to company</p>
                    </div>
                    <ChevronRight className="h-5 w-5 shrink-0 text-ink-300" />
                  </Link>
                  {b.invoiceNo && b.status === "CONFIRMED" && (
                    <div className="flex justify-end border-t border-ink-100 px-4 py-2 sm:px-5">
                      <Link href={`/booking/${b.id}/invoice`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2 text-xs font-semibold text-ink-600 hover:text-brand-700">
                        <Receipt className="h-4 w-4" /> GST invoice
                      </Link>
                    </div>
                  )}
                </Card>
              </li>
            );
          })}
        </ul>
      ) : (
        <EmptyState
          icon={<Luggage className="h-6 w-6" />}
          title={tab === "upcoming" ? "No upcoming trips" : tab === "past" ? "No past trips yet" : "Nothing here"}
          body={tab === "upcoming" ? "Book a flight, hotel or cab and it'll show up here. Corporate fares and your company's billing apply automatically." : "Trips will appear here once they're done."}
          action={
            tab === "upcoming" ? (
              <Link href="/flights" className="inline-flex h-11 items-center rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white shadow-glow hover:bg-brand-700">
                Book a flight
              </Link>
            ) : undefined
          }
        />
      )}
    </div>
  );
}
