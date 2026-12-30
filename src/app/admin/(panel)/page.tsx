import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { AlertTriangle, ArrowRight, Building2, Clock, IndianRupee, Percent, ReceiptText, ShoppingCart, TrendingUp, Wallet } from "lucide-react";
import { db } from "@/lib/db";
import { fmtDate, money, timeAgo } from "@/lib/format";
import { dashboardData, attentionItems, rangeDays, type SP } from "@/lib/admin/queries";
import { marginOf, pct } from "@/lib/admin/constants";
import { BarList, Donut, FunnelChart, RevenueChart } from "@/components/admin/charts";
import { Kpi, PageHeader, Panel, ProductIcon, StatusBadge } from "@/components/admin/ui";
import { cn } from "@/lib/format";
import { signed } from "@/lib/admin/constants";
import { SystemStrip } from "@/components/admin/system-strip";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Dashboard" };

const delta = (a: number, b: number) => (b ? ((a - b) / b) * 100 : a ? 100 : null);

export default async function Dashboard({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const days = rangeDays(sp);
  const [d, att, latest] = await Promise.all([
    dashboardData(days),
    attentionItems(),
    db.booking.findMany({ where: { status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" }, take: 9, include: { company: { select: { name: true } } } }),
  ]);
  const { cur, prev } = d;
  const attentionCount = att.failed.length + att.stuck.length + att.companies.length + att.refunds.length;

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Dashboard"
        sub={`${fmtDate(d.start, { day: "numeric", month: "short" })} – ${fmtDate(new Date(), { day: "numeric", month: "short", year: "numeric" })} · compared with the previous ${days} days`}
        actions={
          <div className="inline-flex rounded-xl border border-ink-200 bg-white p-1 shadow-soft" role="tablist" aria-label="Date range">
            {[7, 30, 90].map((n) => (
              <Link
                key={n}
                href={adminHref(n === 30 ? "/admin" : `/admin?range=${n}`)}
                role="tab"
                aria-selected={n === days}
                className={cn("grid h-9 place-items-center rounded-lg px-3.5 text-sm font-semibold transition", n === days ? "bg-ink-900 text-white" : "text-ink-600 hover:bg-ink-50")}
              >
                {n} days
              </Link>
            ))}
          </div>
        }
      />

      <SystemStrip />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:grid-cols-6">
        <Kpi label="Gross bookings value" value={money(cur.gbv)} delta={delta(cur.gbv, prev.gbv)} sub="confirmed" icon={<IndianRupee className="h-4 w-4" />} />
        <Kpi label="Net margin" value={money(cur.margin)} delta={delta(cur.margin, prev.margin)} sub={cur.gbv ? `${pct((cur.margin / cur.gbv) * 100)} of GBV` : undefined} icon={<TrendingUp className="h-4 w-4" />} />
        <Kpi label="Bookings" value={cur.count.toLocaleString("en-IN")} delta={delta(cur.count, prev.count)} sub="confirmed" icon={<ReceiptText className="h-4 w-4" />} />
        <Kpi label="Conversion rate" value={pct(cur.conversion)} delta={delta(cur.conversion, prev.conversion)} sub="journeys → booked" icon={<Percent className="h-4 w-4" />} />
        <Kpi label="Abandoned value" value={money(cur.abandonedValue)} delta={delta(cur.abandonedValue, prev.abandonedValue)} invert sub={`${cur.abandonedCount} carts`} icon={<ShoppingCart className="h-4 w-4" />} />
        <Kpi label="Avg order value" value={money(cur.aov)} delta={delta(cur.aov, prev.aov)} icon={<Wallet className="h-4 w-4" />} />
      </div>

      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 lg:grid-cols-3">
        <Panel title="Revenue & margin" sub="Confirmed bookings by day of booking" className="lg:col-span-2">
          <RevenueChart data={d.series} />
        </Panel>
        <Panel title="Product mix" sub="Share of gross booking value">
          <Donut data={d.mix} />
          <p className="mt-5 border-t border-ink-100 pt-4 text-xs font-semibold text-ink-500">Net margin by product</p>
          <div className="mt-2 grid grid-cols-2 gap-2 text-xs">
            {d.mix.map((m) => (
              <div key={m.product} className="flex items-center gap-2 rounded-xl bg-ink-50 px-2.5 py-2">
                <ProductIcon product={m.product} size="sm" />
                <span className="min-w-0">
                  <span className="block font-semibold text-ink-900 tabular">{signed(m.margin)}</span>
                  <span className="block text-[11px] text-ink-500">{m.count} bookings</span>
                </span>
              </div>
            ))}
          </div>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 lg:grid-cols-3">
        <Panel
          title="Booking funnel"
          sub="Journeys started in this period, by furthest step reached"
          className="lg:col-span-2"
          action={
            <Link href={adminHref("/admin/funnels")} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700">
              Abandoned carts <ArrowRight className="h-4 w-4" />
            </Link>
          }
        >
          <FunnelChart data={d.funnel} />
        </Panel>
        <Panel title="Needs attention" sub={attentionCount ? `${attentionCount} item${attentionCount > 1 ? "s" : ""} to review` : "All clear"}>
          <ul className="-mx-2 space-y-1">
            {att.companies.map((c) => (
              <AttentionRow key={c.id} href={adminHref(`/admin/corporates/${c.id}`)} icon={<Building2 className="h-4 w-4" />} tone="amber" title={`${c.name} is waiting for approval`} sub={`Signed up ${timeAgo(c.createdAt)}`} />
            ))}
            {att.refunds.map((b) => (
              <AttentionRow key={b.id} href={adminHref(`/admin/bookings/${b.id}`)} icon={<AlertTriangle className="h-4 w-4" />} tone="rose" title={`${b.ref} has money to send back`} sub={`${b.title} · a refund needs your approval or didn't go through`} />
            ))}
            {att.failed.map((b) => (
              <AttentionRow
                key={b.id}
                href={adminHref(`/admin/bookings/${b.id}`)}
                icon={<AlertTriangle className="h-4 w-4" />}
                tone="rose"
                title={`${b.ref} failed — check refund`}
                sub={`${b.title} · ${money(b.total)} · ${b.payments.some((p) => p.status === "SUCCESS") ? "payment still held" : b.payments.length ? "refund issued" : "no payment"}`}
              />
            ))}
            {att.stuck.map((b) => (
              <AttentionRow key={b.id} href={adminHref(`/admin/bookings/${b.id}`)} icon={<Clock className="h-4 w-4" />} tone="sky" title={`${b.ref} is paid but not confirmed`} sub={`Waiting for ${timeAgo(b.updatedAt).replace(" ago", "")}`} />
            ))}
            {att.approvals > 0 && (
              <AttentionRow href={adminHref("/admin/bookings?status=PENDING_APPROVAL")} icon={<Clock className="h-4 w-4" />} tone="brand" title={`${att.approvals} corporate booking${att.approvals > 1 ? "s" : ""} awaiting approval`} sub="Approved by the company's managers" />
            )}
            {!attentionCount && !att.approvals && <li className="px-2 py-8 text-center text-sm text-ink-400">Nothing needs your attention right now.</li>}
          </ul>
        </Panel>
      </div>

      <div className="mt-4 grid gap-4 sm:mt-6 sm:gap-6 lg:grid-cols-3">
        <Panel
          title="Latest bookings"
          className="lg:col-span-2"
          bodyClass="px-0 pb-2"
          action={
            <Link href={adminHref("/admin/bookings")} className="inline-flex items-center gap-1 text-sm font-semibold text-brand-600 hover:text-brand-700">
              View all <ArrowRight className="h-4 w-4" />
            </Link>
          }
        >
          <ul className="divide-y divide-ink-100">
            {latest.map((b) => (
              <li key={b.id}>
                <Link href={adminHref(`/admin/bookings/${b.id}`)} className="flex items-center gap-3 px-5 py-3 transition hover:bg-brand-50/40">
                  <ProductIcon product={b.product} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-ink-900">{b.title}</p>
                    <p className="truncate text-xs text-ink-500">
                      <span className="font-mono">{b.ref}</span> · {b.company?.name ?? b.contactName ?? "Guest"} · {timeAgo(b.createdAt)}
                    </p>
                  </div>
                  <div className="hidden text-right sm:block">
                    <p className="text-sm font-semibold text-ink-900 tabular">{money(b.total)}</p>
                    <p className={cn("text-xs tabular", marginOf(b) < 0 ? "text-rose-600" : "text-emerald-600")}>{signed(marginOf(b))}</p>
                  </div>
                  <StatusBadge status={b.status} />
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
        <div className="space-y-4 sm:space-y-6">
          <Panel title="Top routes" sub="Flights by booking value">
            <BarList items={d.topRoutes} empty="No flight bookings in this period" />
          </Panel>
          <Panel title="Top hotel cities" sub="Hotels by booking value">
            <BarList items={d.topCities} empty="No hotel bookings in this period" />
          </Panel>
        </div>
      </div>
    </div>
  );
}

function AttentionRow({ href, icon, title, sub, tone }: { href: string; icon: React.ReactNode; title: string; sub: string; tone: "amber" | "rose" | "sky" | "brand" }) {
  const t = { amber: "bg-amber-50 text-amber-600", rose: "bg-rose-50 text-rose-600", sky: "bg-sky-50 text-sky-600", brand: "bg-brand-50 text-brand-600" }[tone];
  return (
    <li>
      <Link href={href} className="flex items-start gap-3 rounded-xl px-2 py-2.5 transition hover:bg-ink-50">
        <span className={cn("grid h-8 w-8 shrink-0 place-items-center rounded-lg", t)}>{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-semibold text-ink-900">{title}</span>
          <span className="block truncate text-xs text-ink-500">{sub}</span>
        </span>
        <ArrowRight className="mt-2 h-4 w-4 shrink-0 text-ink-300" />
      </Link>
    </li>
  );
}
