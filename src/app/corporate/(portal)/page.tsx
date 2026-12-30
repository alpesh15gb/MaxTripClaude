import { OFFER } from "@/lib/site/offer";
import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CalendarDays, Car, ClipboardCheck, Hotel, Hourglass, IndianRupee, Luggage, Plane, ShieldCheck, Wallet } from "lucide-react";
import { requireCorporate } from "@/lib/auth";
import { db } from "@/lib/db";
import { addMonths, approvalScope, bookingScope, compliance, isManager, spendByMonth, startOfMonth, travellerName, violationsOf } from "@/lib/corporate/data";
import { fmtDate, money, timeAgo } from "@/lib/format";
import { Card, CardHeader, EmptyState, Stat } from "@/components/ui";
import { ColumnChart } from "@/components/corporate/charts";
import { paymentFingerprint } from "@/lib/booking/service";
import { ApprovalButtons } from "@/components/corporate/approval-buttons";
import { ApprovalResult } from "@/components/corporate/approval-result";
import { Avatar, StatusBadge } from "@/components/corporate/ui";

export const metadata: Metadata = { title: "Dashboard" };

const TILES = [
  { href: "/flights", label: "Flights", sub: "Corporate fares", icon: Plane, tone: "from-brand-500 to-brand-700" },
  { href: "/hotels", label: "Hotels", sub: "Stays within policy", icon: Hotel, tone: "from-accent-400 to-accent-600" },
  { href: "/cabs", label: "Cabs", sub: "Airport & city rides", icon: Car, tone: "from-emerald-500 to-emerald-700" },
  ...(OFFER.insurance ? [{ href: "/insurance", label: "Insurance", sub: "Cover for trips abroad", icon: ShieldCheck, tone: "from-sky-500 to-sky-700" }] : []),
];

const PRODUCT_ICON = { FLIGHT: Plane, HOTEL: Hotel, CAB: Car, INSURANCE: ShieldCheck } as const;

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-IN", { hour: "numeric", hour12: false, timeZone: "Asia/Kolkata" }).format(new Date()));
  return h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

export default async function CorporateDashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireCorporate();
  const c = user.company;
  const manager = isManager(user.role);
  const monthStart = startOfMonth();
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const scope = bookingScope(user);

  const [history, pending, pendingCount, upcoming, myPending] = await Promise.all([
    db.booking.findMany({ where: { ...scope, createdAt: { gte: addMonths(monthStart, -5) } }, select: { createdAt: true, total: true, status: true, policyViolations: true } }),
    manager ? db.booking.findMany({ where: approvalScope(user), include: { traveller: true, user: true }, orderBy: { createdAt: "asc" }, take: 4 }) : Promise.resolve([]),
    manager ? db.booking.count({ where: approvalScope(user) }) : Promise.resolve(0),
    db.booking.findMany({ where: { ...scope, status: { in: ["CONFIRMED", "PENDING_PAYMENT"] }, travelDate: { gte: today } }, include: { traveller: true, user: true }, orderBy: { travelDate: "asc" }, take: 6 }),
    db.booking.count({ where: { companyId: c.id, status: "PENDING_APPROVAL", OR: [{ userId: user.id }, { travellerUserId: user.id }] } }),
  ]);

  const thisMonth = history.filter((b) => b.createdAt >= monthStart);
  const confirmedThisMonth = thisMonth.filter((b) => b.status === "CONFIRMED");
  const spend = confirmedThisMonth.reduce((a, b) => a + b.total, 0);
  const comp = compliance(thisMonth);
  const chart = spendByMonth(history, 6);
  const upcomingCount = await db.booking.count({ where: { ...scope, status: { in: ["CONFIRMED", "PENDING_PAYMENT"] }, travelDate: { gte: today } } });

  const balance =
    c.billingMode === "WALLET"
      ? { label: "Wallet balance", value: money(c.walletBalance), sub: "Prepaid · used for every booking" }
      : c.billingMode === "CREDIT"
        ? { label: "Credit available", value: money(Math.max(0, c.creditLimit - c.creditUsed)), sub: `${money(c.creditUsed)} used of ${money(c.creditLimit)}` }
        : { label: "Billing", value: "Card", sub: "Travellers pay by card at checkout" };

  return (
    <div className="animate-fade-up">
      <div className="mb-6 flex flex-col gap-1 sm:mb-8">
        <p className="text-sm font-medium text-ink-500">{fmtDate(new Date(), { weekday: "long", day: "numeric", month: "long" })}</p>
        <h1 className="text-2xl font-extrabold tracking-tight text-ink-900 sm:text-[28px]">
          {greeting()}, {user.name.split(" ")[0]}
        </h1>
        <p className="text-sm text-ink-500 sm:text-[15px]">
          {manager
            ? pendingCount
              ? `You have ${pendingCount} trip request${pendingCount > 1 ? "s" : ""} waiting for your approval.`
              : `Here's how ${c.name} is travelling this month.`
            : "Where are you off to next? Your company's travel policy and billing apply automatically."}
        </p>
      </div>

      <ApprovalResult user={user} decided={sp.decided} error={sp.error} />

      {/* Quick book */}
      <section aria-label="Book travel" className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        {TILES.map((t) => (
          <Link key={t.href} href={t.href} className="group flex items-center gap-3 rounded-2xl border border-ink-100 bg-white p-3.5 shadow-soft transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift sm:gap-4 sm:p-4">
            <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-gradient-to-br text-white shadow-sm sm:h-12 sm:w-12 ${t.tone}`}>
              <t.icon className="h-5 w-5 sm:h-6 sm:w-6" />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-ink-900">{t.label}</span>
              <span className="hidden truncate text-xs text-ink-500 sm:block">{t.sub}</span>
            </span>
            <ArrowRight className="hidden h-4 w-4 text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600 sm:block" />
          </Link>
        ))}
      </section>

      {/* Stats */}
      <section aria-label="This month" className="mt-6 grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        <Stat label={manager ? "Spend this month" : "My spend this month"} value={money(spend)} sub={`${confirmedThisMonth.length} confirmed booking${confirmedThisMonth.length === 1 ? "" : "s"}`} icon={<IndianRupee className="h-4 w-4" />} />
        {manager ? (
          <Stat label="Trips this month" value={confirmedThisMonth.length} sub={`${upcomingCount} upcoming`} icon={<Luggage className="h-4 w-4" />} tone="accent" />
        ) : (
          <Stat label="Upcoming trips" value={upcomingCount} sub="Confirmed and coming up" icon={<CalendarDays className="h-4 w-4" />} tone="accent" />
        )}
        <Stat
          label="Bookings in policy"
          value={comp ? `${comp.pct}%` : "—"}
          sub={comp ? `${comp.inPolicy} of ${comp.total} this month` : "No bookings yet this month"}
          icon={<ClipboardCheck className="h-4 w-4" />}
          tone="emerald"
        />
        {manager ? (
          <Stat label={balance.label} value={balance.value} sub={balance.sub} icon={<Wallet className="h-4 w-4" />} tone="sky" />
        ) : (
          <Stat label="Awaiting approval" value={myPending} sub={myPending ? "Your approver has been asked" : "Nothing waiting"} icon={<Hourglass className="h-4 w-4" />} tone="sky" />
        )}
      </section>

      <div className="mt-6 grid gap-6 xl:grid-cols-5">
        <div className="min-w-0 space-y-6 xl:col-span-3">
          {manager && (
            <Card>
              <CardHeader
                title="Waiting for your approval"
                subtitle={pendingCount ? "Out-of-policy or flagged trips. Approving books the trip and bills the company." : "You're all caught up."}
                action={
                  pendingCount > 0 ? (
                    <Link href="/corporate/approvals" className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">
                      View all {pendingCount}
                    </Link>
                  ) : undefined
                }
              />
              {pending.length ? (
                <ul className="divide-y divide-ink-100">
                  {pending.map((b) => {
                    const v = violationsOf(b);
                    const Icon = PRODUCT_ICON[b.product as keyof typeof PRODUCT_ICON] ?? Plane;
                    return (
                      <li key={b.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center">
                        <div className="flex min-w-0 flex-1 gap-3">
                          <Avatar name={travellerName(b)} className="h-10 w-10 text-xs" />
                          <div className="min-w-0">
                            <p className="flex flex-wrap items-center gap-x-2 text-sm">
                              <span className="font-bold text-ink-900">{travellerName(b)}</span>
                              <span className="text-ink-400">·</span>
                              <span className="inline-flex items-center gap-1 text-ink-600">
                                <Icon className="h-3.5 w-3.5" /> {b.title}
                              </span>
                            </p>
                            <p className="mt-0.5 text-xs text-ink-500">
                              {b.travelDate ? fmtDate(b.travelDate) : "—"} · <span className="font-bold text-ink-800 tabular">{money(b.total)}</span> · requested {timeAgo(b.createdAt)}
                            </p>
                            {v[0] && <p className="mt-1 text-xs font-medium text-amber-700">{v[0]}{v.length > 1 ? ` (+${v.length - 1} more)` : ""}</p>}
                          </div>
                        </div>
                        <ApprovalButtons bookingId={b.id} seen={paymentFingerprint(b)} returnTo="/corporate" className="sm:w-auto sm:shrink-0" compact />
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <div className="flex items-center gap-3 px-5 py-6 text-sm text-ink-500">
                  <span className="grid h-10 w-10 place-items-center rounded-xl bg-emerald-50 text-emerald-600">
                    <ClipboardCheck className="h-5 w-5" />
                  </span>
                  No requests need your attention right now.
                </div>
              )}
            </Card>
          )}

          <Card>
            <CardHeader
              title={manager ? "Upcoming company trips" : "Your upcoming trips"}
              subtitle={manager ? "Confirmed travel, soonest first." : "Confirmed bookings, soonest first."}
              action={
                <Link href={manager ? "/corporate/bookings" : "/corporate/trips"} className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">
                  {manager ? "All bookings" : "All trips"}
                </Link>
              }
            />
            {upcoming.length ? (
              <ul className="divide-y divide-ink-100">
                {upcoming.map((b) => {
                  const Icon = PRODUCT_ICON[b.product as keyof typeof PRODUCT_ICON] ?? Plane;
                  return (
                    <li key={b.id}>
                      <Link href={`/booking/${b.id}`} className="flex items-center gap-4 px-5 py-3.5 transition hover:bg-ink-50/70">
                        <div className="w-12 shrink-0 rounded-xl border border-ink-100 bg-ink-50 py-1.5 text-center">
                          <p className="text-[10px] font-bold uppercase text-accent-600">{b.travelDate ? fmtDate(b.travelDate, { month: "short" }) : ""}</p>
                          <p className="text-lg font-extrabold leading-none text-ink-900">{b.travelDate ? b.travelDate.getDate() : "—"}</p>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="flex items-center gap-1.5 truncate text-sm font-bold text-ink-900">
                            <Icon className="h-4 w-4 shrink-0 text-ink-400" />
                            <span className="truncate">{b.title}</span>
                          </p>
                          <p className="mt-0.5 truncate text-xs text-ink-500">
                            {manager ? `${travellerName(b)} · ` : ""}
                            {b.subtitle}
                          </p>
                        </div>
                        <div className="hidden text-right sm:block">
                          <p className="text-sm font-bold text-ink-900 tabular">{money(b.total)}</p>
                          <StatusBadge status={b.status} />
                        </div>
                      </Link>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <div className="p-5">
                <EmptyState
                  icon={<Luggage className="h-6 w-6" />}
                  title="No upcoming trips"
                  body="When a trip is booked it shows up here with its dates and status."
                  action={
                    <Link href="/flights" className="inline-flex h-11 items-center rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white shadow-glow hover:bg-brand-700">
                      Book a flight
                    </Link>
                  }
                />
              </div>
            )}
          </Card>
        </div>

        <div className="min-w-0 space-y-6 xl:col-span-2">
          <Card>
            <CardHeader title={manager ? "Company spend by month" : "My spend by month"} subtitle="Confirmed bookings, last 6 months" />
            <div className="px-5 pb-5 pt-6">
              <ColumnChart data={chart.map((m) => ({ label: m.label, value: m.value, sub: `${m.count} booking${m.count === 1 ? "" : "s"}` }))} label="Spend by month" />
              <div className="mt-5 flex items-center justify-between rounded-xl bg-ink-50 px-4 py-3 text-sm">
                <span className="text-ink-500">6-month total</span>
                <span className="font-extrabold text-ink-900 tabular">{money(chart.reduce((a, m) => a + m.value, 0))}</span>
              </div>
            </div>
          </Card>

          <Card>
            <CardHeader title="Your travel policy" subtitle="What you can book without approval" action={<Link href="/corporate/policy" className="shrink-0 text-sm font-semibold text-brand-700 hover:underline">Details</Link>} />
            {c.policy ? (
              <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-b-2xl bg-ink-100 text-sm">
                {[
                  ["Flights up to", money(c.policy.maxFlightFare)],
                  ["Cabin", { ECONOMY: "Economy", PREMIUM_ECONOMY: "Premium economy", BUSINESS: "Business", FIRST: "First" }[c.policy.maxCabin] ?? c.policy.maxCabin],
                  ["Hotels per night", money(c.policy.maxHotelPerNight)],
                  ["Book ahead", `${c.policy.minAdvanceDays} day${c.policy.minAdvanceDays === 1 ? "" : "s"}`],
                ].map(([k, v]) => (
                  <div key={k} className="bg-white px-5 py-3.5">
                    <dt className="text-xs text-ink-500">{k}</dt>
                    <dd className="mt-0.5 font-bold text-ink-900 tabular">{v}</dd>
                  </div>
                ))}
              </dl>
            ) : (
              <p className="px-5 py-4 text-sm text-ink-500">No policy set — every booking goes straight through.</p>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
