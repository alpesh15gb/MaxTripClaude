import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, ChevronLeft, ChevronRight, Download, FileText, Receipt, Search } from "lucide-react";
import { requireCorporate } from "@/lib/auth";
import { db } from "@/lib/db";
import { isManager, PRODUCT_LABEL, travellerName, violationsOf } from "@/lib/corporate/data";
import { bookingsWhere, filterQuery, readFilters, STATUS_FILTERS } from "@/lib/corporate/bookings";
import { STATUS_LABEL } from "@/lib/booking/types";
import { cn, fmtDate, money } from "@/lib/format";
import { Badge, Card, EmptyState, Input, Select } from "@/components/ui";
import { PageHeader, StatusBadge, Table, Td } from "@/components/corporate/ui";

export const metadata: Metadata = { title: "Bookings" };
const PER_PAGE = 25;

export default async function BookingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireCorporate();
  const manager = isManager(user.role);
  const f = readFilters(sp);
  const where = bookingsWhere(user, f);
  const page = Math.max(1, Number(sp.page) || 1);

  const [rows, total, sum, employees, depts] = await Promise.all([
    db.booking.findMany({ where, include: { traveller: true, user: true }, orderBy: { createdAt: "desc" }, skip: (page - 1) * PER_PAGE, take: PER_PAGE }),
    db.booking.count({ where }),
    db.booking.aggregate({ where: { AND: [where, { status: "CONFIRMED" }] }, _sum: { total: true } }),
    manager ? db.user.findMany({ where: { companyId: user.companyId }, select: { id: true, name: true }, orderBy: { name: "asc" } }) : Promise.resolve([]),
    manager
      ? db.user.findMany({ where: { companyId: user.companyId, department: { not: null } }, select: { department: true }, distinct: ["department"], orderBy: { department: "asc" } })
      : Promise.resolve([]),
  ]);
  const pages = Math.max(1, Math.ceil(total / PER_PAGE));
  const active = Object.values(f).some(Boolean);
  const exportHref = `/corporate/bookings/export${filterQuery(f)}`;

  return (
    <div className="animate-fade-up">
      <PageHeader
        title={manager ? "Company bookings" : "My bookings"}
        sub={manager ? "Every trip booked on your company account, with invoices." : "Trips you've booked or that were booked for you."}
        action={
          <a href={exportHref} className="inline-flex h-11 items-center gap-2 rounded-xl border border-ink-200 bg-white px-4 text-sm font-semibold text-ink-800 shadow-soft hover:bg-ink-50">
            <Download className="h-4 w-4" /> Export CSV
          </a>
        }
      />

      <Card className="mb-5 p-4">
        <form method="get" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-[1.4fr_repeat(3,1fr)]" role="search" aria-label="Filter bookings">
          <div className="relative sm:col-span-2 lg:col-span-1">
            <label htmlFor="q" className="sr-only">
              Search
            </label>
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input id="q" name="q" defaultValue={f.q} placeholder="Ref, PNR or route" className="pl-10" />
          </div>
          <Select name="status" defaultValue={f.status ?? ""} aria-label="Status">
            <option value="">All statuses</option>
            {STATUS_FILTERS.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </Select>
          <Select name="product" defaultValue={f.product ?? ""} aria-label="Product">
            <option value="">All products</option>
            {Object.entries(PRODUCT_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </Select>
          <Select name="policy" defaultValue={f.policy ?? ""} aria-label="Policy">
            <option value="">In & out of policy</option>
            <option value="in">In policy</option>
            <option value="out">Out of policy</option>
          </Select>
          {manager && (
            <>
              <Select name="employee" defaultValue={f.employee ?? ""} aria-label="Employee">
                <option value="">All employees</option>
                {employees.map((e) => (
                  <option key={e.id} value={e.id}>
                    {e.name}
                  </option>
                ))}
              </Select>
              <Select name="dept" defaultValue={f.dept ?? ""} aria-label="Department">
                <option value="">All departments</option>
                {depts.map((d) => (
                  <option key={d.department} value={d.department!}>
                    {d.department}
                  </option>
                ))}
              </Select>
            </>
          )}
          <div className="flex items-center gap-2">
            <label htmlFor="from" className="shrink-0 whitespace-nowrap text-xs font-semibold text-ink-500">
              Travel from
            </label>
            <Input id="from" type="date" name="from" defaultValue={f.from} />
          </div>
          <div className="flex items-center gap-2">
            <label htmlFor="to" className="shrink-0 text-xs font-semibold text-ink-500">
              to
            </label>
            <Input id="to" type="date" name="to" defaultValue={f.to} />
          </div>
          <div className="flex gap-2 sm:col-span-2 lg:col-span-4 xl:col-span-4 xl:justify-end">
            {active && (
              <Link href="/corporate/bookings" className="inline-flex h-11 items-center rounded-xl px-4 text-sm font-semibold text-ink-600 hover:bg-ink-100">
                Clear filters
              </Link>
            )}
            <button type="submit" className="inline-flex h-11 items-center rounded-xl bg-ink-900 px-5 text-sm font-semibold text-white hover:bg-ink-800">
              Apply filters
            </button>
          </div>
        </form>
      </Card>

      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 text-sm text-ink-500">
        <p>
          <span className="font-bold text-ink-900">{total}</span> booking{total === 1 ? "" : "s"}
          {active ? " match your filters" : ""}
        </p>
        <p>
          Confirmed spend: <span className="font-bold text-ink-900 tabular">{money(sum._sum.total ?? 0)}</span>
        </p>
      </div>

      {rows.length ? (
        <Card className="overflow-hidden">
          <Table head={["Ref", "Traveller", "Trip", "Travel date", "Amount", "Status", "Policy", ""]}>
            {rows.map((b) => {
              const v = violationsOf(b);
              return (
                <tr key={b.id} className="group transition hover:bg-ink-50/60">
                  <Td>
                    <Link href={`/booking/${b.id}`} className="font-mono text-[13px] font-bold text-brand-700 hover:underline">
                      {b.ref}
                    </Link>
                    <p className="text-[11px] text-ink-400">{fmtDate(b.createdAt, { day: "numeric", month: "short" })}</p>
                  </Td>
                  <Td>
                    <p className="whitespace-nowrap font-semibold text-ink-900">{travellerName(b)}</p>
                    <p className="whitespace-nowrap text-xs text-ink-500">{b.traveller?.department ?? b.user?.department ?? ""}</p>
                  </Td>
                  <Td className="max-w-72">
                    <Link href={`/booking/${b.id}`} className="block truncate font-semibold text-ink-900 group-hover:text-brand-700">
                      {b.title}
                    </Link>
                    <p className="truncate text-xs text-ink-500">
                      {PRODUCT_LABEL[b.product]?.replace(/s$/, "")}
                      {b.pnr ? ` · PNR ${b.pnr}` : ""}
                    </p>
                  </Td>
                  <Td className="whitespace-nowrap text-ink-700">{b.travelDate ? fmtDate(b.travelDate, { day: "numeric", month: "short", year: "numeric" }) : "—"}</Td>
                  <Td className="whitespace-nowrap font-bold text-ink-900 tabular">{money(b.total)}</Td>
                  <Td>
                    <StatusBadge status={b.status} />
                  </Td>
                  <Td>
                    {v.length ? (
                      <span title={v.join("\n")}>
                        <Badge tone="attention">
                          <AlertTriangle className="h-3 w-3" /> Out
                        </Badge>
                      </span>
                    ) : (
                      <Badge tone="positive">In</Badge>
                    )}
                  </Td>
                  <Td className="text-right">
                    {b.invoiceNo ? (
                      <Link href={`/booking/${b.id}/invoice`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-ink-600 hover:bg-white hover:text-brand-700" aria-label={`Invoice for ${b.ref}`}>
                        <Receipt className="h-4 w-4" /> Invoice
                      </Link>
                    ) : (
                      <span className="px-2.5 text-xs text-ink-300">—</span>
                    )}
                  </Td>
                </tr>
              );
            })}
          </Table>
          {pages > 1 && (
            <div className="flex items-center justify-between border-t border-ink-100 px-5 py-3 text-sm">
              <span className="text-ink-500">
                Page {page} of {pages}
              </span>
              <div className="flex gap-2">
                <Link
                  aria-disabled={page <= 1}
                  href={`/corporate/bookings${filterQuery(f, { page: String(page - 1) })}`}
                  className={cn("inline-flex h-10 items-center gap-1 rounded-xl border border-ink-200 px-3 font-semibold text-ink-700 hover:bg-ink-50", page <= 1 && "pointer-events-none opacity-40")}
                >
                  <ChevronLeft className="h-4 w-4" /> Previous
                </Link>
                <Link
                  aria-disabled={page >= pages}
                  href={`/corporate/bookings${filterQuery(f, { page: String(page + 1) })}`}
                  className={cn("inline-flex h-10 items-center gap-1 rounded-xl border border-ink-200 px-3 font-semibold text-ink-700 hover:bg-ink-50", page >= pages && "pointer-events-none opacity-40")}
                >
                  Next <ChevronRight className="h-4 w-4" />
                </Link>
              </div>
            </div>
          )}
        </Card>
      ) : (
        <EmptyState
          icon={<FileText className="h-6 w-6" />}
          title={active ? "No bookings match these filters" : "No bookings yet"}
          body={active ? "Try widening the dates or clearing a filter." : "Bookings made on your company account will appear here."}
          action={
            active ? (
              <Link href="/corporate/bookings" className="inline-flex h-11 items-center rounded-xl border border-ink-200 bg-white px-5 text-sm font-semibold text-ink-800 hover:bg-ink-50">
                Clear filters
              </Link>
            ) : (
              <Link href="/flights" className="inline-flex h-11 items-center rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white shadow-glow hover:bg-brand-700">
                Book travel
              </Link>
            )
          }
        />
      )}
    </div>
  );
}
