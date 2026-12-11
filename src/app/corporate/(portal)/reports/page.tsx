import type { Metadata } from "next";
import Link from "next/link";
import { BedDouble, ClipboardCheck, Download, IndianRupee, Plane, Users } from "lucide-react";
import { requireCorporate } from "@/lib/auth";
import { PRODUCT_LABEL } from "@/lib/corporate/data";
import { PERIODS } from "@/lib/corporate/period";
import { companyReport } from "@/lib/corporate/reports";
import { cn, fmtDate, money } from "@/lib/format";
import { Card, CardHeader, Stat } from "@/components/ui";
import { BarList, ColumnChart, Ring, ShareBar } from "@/components/corporate/charts";
import { PageHeader, Table, Td } from "@/components/corporate/ui";

export const metadata: Metadata = { title: "Reports" };

const PRODUCT_COLOR: Record<string, string> = { FLIGHT: "bg-brand-600", HOTEL: "bg-accent-500", CAB: "bg-emerald-500", INSURANCE: "bg-sky-500" };

export default async function ReportsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireCorporate(["CORP_ADMIN", "CORP_APPROVER"]);
  const r = await companyReport(user.companyId!, sp.period);
  const rangeLabel = `${fmtDate(r.period.from, { day: "numeric", month: "short", year: "numeric" })} – ${fmtDate(new Date(r.period.to.getTime() - 86400000), { day: "numeric", month: "short", year: "numeric" })}`;

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Travel reports"
        sub={`${r.period.label} · ${rangeLabel}. Confirmed bookings only, by date booked.`}
        action={
          <a href={`/corporate/reports/export?period=${r.period.key}`} className="inline-flex h-11 items-center gap-2 rounded-xl border border-ink-200 bg-white px-4 text-sm font-semibold text-ink-800 shadow-soft hover:bg-ink-50">
            <Download className="h-4 w-4" /> Export CSV
          </a>
        }
      />

      <nav aria-label="Reporting period" className="mb-6 flex gap-1 overflow-x-auto rounded-2xl border border-ink-100 bg-white p-1 shadow-soft scrollbar-none lg:inline-flex">
        {PERIODS.map((p) => (
          <Link
            key={p.key}
            href={`/corporate/reports?period=${p.key}`}
            aria-current={p.key === r.period.key ? "page" : undefined}
            className={cn("inline-flex h-10 shrink-0 items-center rounded-xl px-4 text-sm font-semibold transition", p.key === r.period.key ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-ink-50 hover:text-ink-900")}
          >
            {p.label}
          </Link>
        ))}
      </nav>

      <section className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4" aria-label="Summary">
        <Stat label="Total spend" value={money(r.spend)} sub={`${r.count} confirmed booking${r.count === 1 ? "" : "s"}`} icon={<IndianRupee className="h-4 w-4" />} />
        <Stat label="Average flight fare" value={r.flights.pax ? money(r.flights.avgPerTraveller) : "—"} sub={`per traveller · ${r.flights.count} flight booking${r.flights.count === 1 ? "" : "s"}`} icon={<Plane className="h-4 w-4" />} tone="accent" />
        <Stat label="Hotel nights" value={r.hotelNights} sub={r.hotelNights ? `${money(r.hotelSpend / r.hotelNights)} average per room-night` : "No stays in this period"} icon={<BedDouble className="h-4 w-4" />} tone="amber" />
        <Stat label="People who travelled" value={r.travellers} sub={`${r.cancelled} cancelled · ${r.rejected} rejected`} icon={<Users className="h-4 w-4" />} tone="sky" />
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-3">
        <Card className="xl:col-span-2">
          <CardHeader title="Spend by month" subtitle="Confirmed bookings" />
          <div className="px-5 pb-5 pt-6">
            <ColumnChart data={r.byMonth.map((m) => ({ label: m.label, value: m.value, sub: `${m.count} booking${m.count === 1 ? "" : "s"}` }))} highlightLast={r.period.key !== "last"} label="Spend by month" height={200} />
          </div>
        </Card>
        <Card>
          <CardHeader title="Policy compliance" subtitle="Share of bookings made within your travel policy" />
          <div className="p-5">
            <div className="flex items-center gap-5">
              <Ring pct={r.compliance?.pct ?? null} label="Policy compliance" />
              <div className="text-sm">
                {r.compliance ? (
                  <>
                    <p className="font-bold text-ink-900">
                      {r.compliance.inPolicy} of {r.compliance.total} bookings
                    </p>
                    <p className="mt-0.5 text-ink-500">were inside your travel policy.</p>
                  </>
                ) : (
                  <p className="text-ink-500">No bookings to measure in this period.</p>
                )}
              </div>
            </div>
            {r.reasons.length > 0 && (
              <div className="mt-5 border-t border-ink-100 pt-4">
                <p className="mb-2 text-xs font-bold uppercase tracking-wide text-ink-400">Why trips went out of policy</p>
                <ul className="space-y-1.5 text-sm">
                  {r.reasons.map((x) => (
                    <li key={x.label} className="flex justify-between gap-3">
                      <span className="text-ink-700">{x.label}</span>
                      <span className="font-bold text-ink-900 tabular">{x.value}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            <Link href="/corporate/policy" className="mt-5 inline-flex items-center gap-1.5 text-sm font-semibold text-brand-700 hover:underline">
              <ClipboardCheck className="h-4 w-4" /> Review travel policy
            </Link>
          </div>
        </Card>
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader title="Spend by product" />
          <div className="space-y-5 p-5">
            <ShareBar items={r.byProduct.map((p) => ({ label: PRODUCT_LABEL[p.product], value: p.value, className: PRODUCT_COLOR[p.product] }))} />
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-[11px] font-bold uppercase tracking-wide text-ink-500">
                  <th className="pb-2">Product</th>
                  <th className="pb-2 text-right">Bookings</th>
                  <th className="pb-2 text-right">Spend</th>
                  <th className="pb-2 text-right">Average</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-100">
                {r.byProduct.map((p) => (
                  <tr key={p.product}>
                    <td className="py-2.5">
                      <span className="inline-flex items-center gap-2 font-semibold text-ink-800">
                        <span className={cn("h-2.5 w-2.5 rounded-sm", PRODUCT_COLOR[p.product])} />
                        {PRODUCT_LABEL[p.product]}
                      </span>
                    </td>
                    <td className="py-2.5 text-right tabular text-ink-700">{p.count}</td>
                    <td className="py-2.5 text-right font-bold tabular text-ink-900">{money(p.value)}</td>
                    <td className="py-2.5 text-right tabular text-ink-600">{p.count ? money(p.value / p.count) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHeader title="Spend by department" subtitle="Attributed to the traveller's department" />
          <div className="p-5">
            <BarList items={r.byDept.map((d) => ({ label: d.label, value: d.value, sub: `${d.count} booking${d.count === 1 ? "" : "s"}` }))} />
          </div>
        </Card>
      </div>

      <Card className="mt-6 overflow-hidden">
        <CardHeader title="Top travellers" subtitle="By confirmed spend in this period" />
        {r.byEmployee.length ? (
          <Table head={["#", "Traveller", "Bookings", "Spend", "Share of total"]}>
            {r.byEmployee.map((e, i) => (
              <tr key={e.label} className="hover:bg-ink-50/60">
                <Td className="w-12 text-ink-400 tabular">{i + 1}</Td>
                <Td className="font-semibold text-ink-900">{e.label}</Td>
                <Td className="tabular text-ink-700">{e.count}</Td>
                <Td className="font-bold tabular text-ink-900">{money(e.value)}</Td>
                <Td>
                  <div className="flex items-center gap-3">
                    <div className="h-2 w-28 overflow-hidden rounded-full bg-ink-100">
                      <div className="h-full rounded-full bg-brand-500" style={{ width: `${r.spend ? (e.value / r.spend) * 100 : 0}%` }} />
                    </div>
                    <span className="text-xs font-semibold text-ink-600 tabular">{r.spend ? Math.round((e.value / r.spend) * 100) : 0}%</span>
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        ) : (
          <p className="px-5 py-10 text-center text-sm text-ink-500">No confirmed bookings in this period.</p>
        )}
      </Card>
    </div>
  );
}
