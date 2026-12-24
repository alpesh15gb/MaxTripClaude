import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { Building2, Download, SearchX, X } from "lucide-react";
import { db } from "@/lib/db";
import { cn, fmtDate, money } from "@/lib/format";
import { STATUS_LABEL } from "@/lib/booking/types";
import { bookingFilters, bookingWhere, pageOf, PAGE_SIZE, type SP } from "@/lib/admin/queries";
import { marginOf, PRODUCTS, PRODUCT_LABEL, signed, STATUSES } from "@/lib/admin/constants";
import { FilterForm, PillSelect } from "@/components/admin/client";
import { Empty, hrefWith, PageHeader, Pagination, ProductIcon, StatusBadge, Table, Td, Th, Tr } from "@/components/admin/ui";
import { buttonClass } from "@/components/ui";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Bookings" };

export default async function BookingsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const f = bookingFilters(sp);
  const page = pageOf(sp);
  const where = bookingWhere(f);
  const [rows, total, agg] = await Promise.all([
    db.booking.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * PAGE_SIZE,
      take: PAGE_SIZE,
      include: { company: { select: { name: true } }, user: { select: { name: true, email: true } } },
    }),
    db.booking.count({ where }),
    db.booking.aggregate({ where: { AND: [where, { status: "CONFIRMED" }] }, _sum: { total: true, markup: true, convenienceFee: true, discount: true }, _count: true }),
  ]);
  const plain: Record<string, string | undefined> = { ...f };
  const filtered = Object.values(f).some(Boolean);
  const exportHref = hrefWith(adminHref("/admin/bookings/export"), plain, {});
  const confirmedMargin = (agg._sum.markup ?? 0) + (agg._sum.convenienceFee ?? 0) - (agg._sum.discount ?? 0);

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Bookings"
        sub={`${total.toLocaleString("en-IN")} booking${total === 1 ? "" : "s"}${filtered ? " match your filters" : ""} · ${agg._count} confirmed worth ${money(agg._sum.total ?? 0)} (${signed(confirmedMargin)} margin)`}
        actions={
          <a href={exportHref} className={buttonClass("outline", "sm")} download>
            <Download className="h-4 w-4" /> Export CSV
          </a>
        }
      />

      <div className="mb-4 rounded-2xl border border-ink-100 bg-white p-3 shadow-soft">
        <FilterForm action={adminHref("/admin/bookings")}>
          <label className="sr-only" htmlFor="bq">
            Search
          </label>
          <input
            id="bq"
            name="q"
            defaultValue={f.q}
            placeholder="Ref, PNR, name, email, phone…"
            className="h-10 w-full rounded-full border border-ink-200 bg-white px-4 text-sm focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-500/15 sm:w-52"
          />
          <PillSelect name="status" defaultValue={f.status ?? ""} active={!!f.status} aria-label="Status">
            <option value="">All statuses</option>
            <option value="ATTENTION">Needs attention</option>
            {STATUSES.filter((s) => s !== "DRAFT").map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
            <option value="DRAFT">Not paid (drafts)</option>
          </PillSelect>
          <PillSelect name="product" defaultValue={f.product ?? ""} active={!!f.product} aria-label="Product">
            <option value="">All products</option>
            {PRODUCTS.map((p) => (
              <option key={p} value={p}>
                {PRODUCT_LABEL[p]}
              </option>
            ))}
          </PillSelect>
          <PillSelect name="channel" defaultValue={f.channel ?? ""} active={!!f.channel} aria-label="Channel">
            <option value="">B2C & Corporate</option>
            <option value="B2C">B2C only</option>
            <option value="CORPORATE">Corporate only</option>
          </PillSelect>
          <div className="flex min-w-0 max-w-full items-center gap-1.5 rounded-full border border-ink-200 bg-white pl-3.5 pr-1.5 text-sm text-ink-500">
            <span className="text-xs font-medium">Booked</span>
            <input type="date" name="from" defaultValue={f.from} aria-label="From date" className="h-9 min-w-0 flex-1 bg-transparent sm:flex-none text-sm text-ink-700 focus:outline-none" />
            <span>–</span>
            <input type="date" name="to" defaultValue={f.to} aria-label="To date" className="h-9 min-w-0 flex-1 bg-transparent sm:flex-none text-sm text-ink-700 focus:outline-none" />
          </div>
          {f.customer && <input type="hidden" name="customer" value={f.customer} />}
          {f.company && <input type="hidden" name="company" value={f.company} />}
          <button type="submit" className="sr-only">
            Apply filters
          </button>
          {filtered && (
            <Link href={adminHref("/admin/bookings")} className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-ink-500 hover:bg-ink-100 hover:text-ink-800">
              <X className="h-4 w-4" /> Clear
            </Link>
          )}
        </FilterForm>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-ink-100 bg-white shadow-soft">
          <Empty
            icon={<SearchX className="h-6 w-6" />}
            title="No bookings found"
            body={f.q ? `Nothing matches “${f.q}”. Try a booking ref like MT…, a PNR, an email or a 10-digit phone number.` : "Try widening the date range or clearing a filter."}
            action={
              filtered ? (
                <Link href={adminHref("/admin/bookings")} className={buttonClass("outline", "sm")}>
                  Clear filters
                </Link>
              ) : undefined
            }
          />
        </div>
      ) : (
        <>
          {/* Mobile cards */}
          <ul className="space-y-2.5 md:hidden">
            {rows.map((b) => (
              <li key={b.id}>
                <Link href={adminHref(`/admin/bookings/${b.id}`)} className="block rounded-2xl border border-ink-100 bg-white p-4 shadow-soft active:bg-ink-50">
                  <div className="flex items-start gap-3">
                    <ProductIcon product={b.product} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold text-ink-900">{b.title}</p>
                      <p className="truncate text-xs text-ink-500">{b.company?.name ?? b.contactName ?? b.user?.name ?? "Guest"}</p>
                    </div>
                    <StatusBadge status={b.status} />
                  </div>
                  <div className="mt-3 flex items-center justify-between text-xs text-ink-500">
                    <span className="font-mono">{b.ref}</span>
                    <span>{b.travelDate ? `Travel ${fmtDate(b.travelDate)}` : ""}</span>
                    <span className="text-sm font-bold text-ink-900 tabular">{money(b.total)}</span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          <Table className="hidden md:block" minWidth={1040}>
            <thead>
              <tr>
                <Th>Ref</Th>
                <Th>Booking</Th>
                <Th>Customer</Th>
                <Th>Travel</Th>
                <Th>Created</Th>
                <Th right>Total</Th>
                <Th right>Margin</Th>
                <Th>Status</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((b) => {
                const m = marginOf(b);
                return (
                  <Tr key={b.id}>
                    <Td>
                      <Link href={adminHref(`/admin/bookings/${b.id}`)} className="font-mono text-[13px] font-semibold text-brand-700 hover:underline">
                        {b.ref}
                      </Link>
                      {b.pnr && <p className="mt-0.5 font-mono text-[11px] text-ink-400">PNR {b.pnr}</p>}
                    </Td>
                    <Td className="max-w-72">
                      <Link href={adminHref(`/admin/bookings/${b.id}`)} className="flex items-center gap-3">
                        <ProductIcon product={b.product} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-ink-900">{b.title}</span>
                          <span className="block truncate text-xs text-ink-500">{b.subtitle}</span>
                        </span>
                      </Link>
                    </Td>
                    <Td className="max-w-52">
                      {b.channel === "CORPORATE" ? (
                        <span className="flex items-center gap-1.5">
                          <Building2 className="h-3.5 w-3.5 shrink-0 text-brand-500" />
                          <span className="truncate font-medium text-ink-800">{b.company?.name}</span>
                        </span>
                      ) : (
                        <span className="block truncate font-medium text-ink-800">{b.contactName ?? b.user?.name ?? "Guest"}</span>
                      )}
                      <span className="block truncate text-xs text-ink-500">{b.contactEmail ?? b.user?.email ?? "—"}</span>
                    </Td>
                    <Td className="whitespace-nowrap text-ink-700">{b.travelDate ? fmtDate(b.travelDate, { day: "numeric", month: "short", year: "2-digit" }) : "—"}</Td>
                    <Td className="whitespace-nowrap text-ink-500">
                      {fmtDate(b.createdAt, { day: "numeric", month: "short" })}
                      <span className="block text-[11px] text-ink-400">{fmtDate(b.createdAt, { hour: "2-digit", minute: "2-digit" })}</span>
                    </Td>
                    <Td right className="font-semibold text-ink-900">
                      {money(b.total)}
                    </Td>
                    <Td right className={cn("font-medium", b.status !== "CONFIRMED" ? "text-ink-400" : m < 0 ? "text-rose-600" : "text-emerald-600")}>
                      {signed(m)}
                    </Td>
                    <Td>
                      <StatusBadge status={b.status} />
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination base={adminHref("/admin/bookings")} sp={plain} page={page} pageSize={PAGE_SIZE} total={total} />
        </>
      )}
    </div>
  );
}
