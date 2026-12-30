import type { Metadata } from "next";
import Link from "next/link";
import { ChevronRight, Plus } from "lucide-react";
import { ProductIcon } from "@/components/site/product-icon";
import { Alert, Badge, EmptyState, LinkButton } from "@/components/ui";
import { Maxi } from "@/components/maxi";
import { forgetBookingsAction } from "@/app/actions/booking";
import { currentUser } from "@/lib/auth";
import { grantedBookingIds } from "@/lib/booking/guest-access";
import { visitorId } from "@/lib/funnel";
import { FindBookingForm } from "@/components/booking/find-booking-form";
import { customerStatus, STATUS_TONE } from "@/lib/booking/types";
import { db } from "@/lib/db";
import { cn, fmtDate, money } from "@/lib/format";

export const metadata: Metadata = { title: "My trips", robots: { index: false, follow: true } };

const TABS = [
  { key: "upcoming", label: "Upcoming" },
  { key: "past", label: "Completed" },
  { key: "cancelled", label: "Cancelled" },
] as const;
type Tab = (typeof TABS)[number]["key"];

const CANCELLED = ["CANCELLED", "REJECTED", "FAILED"];
const PRODUCT_TONE: Record<string, string> = {
  FLIGHT: "bg-brand-50 text-brand-600",
  HOTEL: "bg-accent-50 text-accent-600",
  CAB: "bg-emerald-50 text-emerald-600",
  INSURANCE: "bg-sky-50 text-sky-600",
};

export default async function TripsPage({ searchParams }: { searchParams: Promise<{ tab?: string; payment?: string }> }) {
  const user = await currentUser();
  const sp = await searchParams;
  const tab: Tab = TABS.some((t) => t.key === sp.tab) ? (sp.tab as Tab) : "upcoming";

  // Guests see bookings made on this device or found with "Find a booking"; members see all of theirs.
  const guestIds = user ? [] : await grantedBookingIds();
  const sid = user ? null : await visitorId();
  const where = user
    ? { OR: [{ userId: user.id }, { travellerUserId: user.id }] }
    : { OR: [...(guestIds.length ? [{ id: { in: guestIds } }] : []), ...(sid ? [{ sessionId: sid, userId: null }] : [])] };
  const all = !user && !where.OR.length ? [] : await db.booking.findMany({
    where,
    include: { payments: { select: { status: true } } },
    orderBy: [{ travelDate: "asc" }, { createdAt: "desc" }],
    take: 200,
  });
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  // Unpaid drafts with no follow-through are noise; keep only ones that can still be completed.
  const live = all.filter((b) => b.status !== "DRAFT" || (b.travelDate && b.travelDate >= startOfToday && Date.now() - b.createdAt.getTime() < 3 * 86400_000));
  const group = (b: (typeof all)[number]): Tab => {
    if (CANCELLED.includes(b.status)) return "cancelled";
    const end = b.endDate ?? b.travelDate;
    return end && end < startOfToday ? "past" : "upcoming";
  };
  const counts = { upcoming: 0, past: 0, cancelled: 0 } as Record<Tab, number>;
  for (const b of live) counts[group(b)]++;
  let list = live.filter((b) => group(b) === tab);
  if (tab !== "upcoming") list = list.reverse();

  return (
    <div className="container-page py-8 sm:py-10">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-ink-900 sm:text-3xl">My trips</h1>
          <p className="mt-1 text-sm text-ink-500">
            {user ? <>Tickets, vouchers and booking status for {user.name.split(" ")[0]}.</> : <>Bookings made on this device, and any you look up below.</>}
          </p>
        </div>
        <LinkButton href="/" variant="secondary" size="sm">
          <Plus className="h-4 w-4" /> Plan a new trip
        </LinkButton>
      </div>

      {sp.payment === "error" && (
        <Alert tone="warning" title="We couldn't read the payment answer" className="mt-6">
          If you have just paid, please don&apos;t pay again. We check with the bank by ourselves within a few minutes and email you. Your trip below shows where it stands.
        </Alert>
      )}

      {!user && (
        <section className="mt-6 rounded-2xl border border-ink-100 bg-white p-4 shadow-soft sm:p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-base font-bold text-ink-900">Find a booking</h2>
            <p className="text-sm text-ink-500">
              Have an account?{" "}
              <Link href="/login?next=%2Ftrips" className="font-bold text-brand-700 hover:underline">
                Log in to see all your trips
              </Link>
            </p>
          </div>
          <FindBookingForm compact />
          {all.length > 0 && (
            <form action={forgetBookingsAction} className="mt-3 border-t border-ink-100 pt-3 text-sm text-ink-500">
              On a shared computer?{" "}
              <button type="submit" className="font-bold text-brand-700 hover:underline">
                Forget bookings on this device
              </button>
            </form>
          )}
        </section>
      )}

      <nav aria-label="Trip status" className="mt-6 flex gap-1 overflow-x-auto rounded-2xl border border-ink-100 bg-white p-1 shadow-soft scrollbar-none sm:inline-flex">
        {TABS.map((t) => (
          <Link
            key={t.key}
            href={`/trips?tab=${t.key}`}
            aria-current={tab === t.key ? "page" : undefined}
            className={cn(
              "inline-flex h-10 flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-xl px-2.5 text-sm font-bold sm:px-4 transition sm:flex-none",
              tab === t.key ? "bg-brand-600 text-white shadow-glow" : "text-ink-600 hover:bg-ink-50",
            )}
          >
            {t.label}
            <span className={cn("rounded-full px-1.5 text-[11px] tabular", tab === t.key ? "bg-white/20" : "bg-ink-100 text-ink-500")}>{counts[t.key]}</span>
          </Link>
        ))}
      </nav>

      <div className="mt-6">
        {list.length === 0 ? (
          <EmptyState
            art={<Maxi pose="trip" className="h-32" />}
            title={tab === "upcoming" ? "No upcoming trips" : tab === "past" ? "No completed trips yet" : "No cancelled bookings"}
            body={tab === "upcoming" ? "Where to next? Fares for next week are live now." : "Your trips will show up here."}
            action={tab === "upcoming" ? <LinkButton href="/">Search flights & hotels</LinkButton> : undefined}
          />
        ) : (
          <ul className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {list.map((b) => {
              const href = ["DRAFT", "PENDING_PAYMENT", "PAYMENT_FAILED"].includes(b.status) ? `/checkout/${b.id}` : `/booking/${b.id}`;
              return (
                <li key={b.id}>
                  <Link href={href} className="group flex h-full items-start gap-4 rounded-2xl border border-ink-100 bg-white p-4 shadow-soft transition hover:border-brand-200 hover:shadow-lift sm:p-5">
                    <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl sm:h-12 sm:w-12 sm:rounded-2xl", PRODUCT_TONE[b.product] ?? "bg-ink-100 text-ink-600")}>
                      <ProductIcon product={b.product} className="h-5 w-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-3">
                        <p className="line-clamp-2 text-base font-bold leading-snug text-ink-900">{b.title}</p>
                        <Badge tone={STATUS_TONE[b.status] ?? "neutral"} className="shrink-0">
                          {customerStatus(b)}
                        </Badge>
                      </div>
                      {b.subtitle && <p className="mt-0.5 truncate text-sm text-ink-500">{b.subtitle}</p>}
                      <div className="mt-3 flex items-center justify-between gap-3 text-xs">
                        <span className="min-w-0 truncate text-ink-500">
                          {b.travelDate ? fmtDate(b.travelDate, { day: "numeric", month: "short", year: "numeric" }) : "Date to be confirmed"}
                          <span className="mx-1.5 text-ink-300">·</span>
                          <span className="font-mono font-semibold text-ink-600">{b.ref}</span>
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1 font-extrabold text-ink-900 tabular">
                          {money(b.total)}
                          <ChevronRight className="h-4 w-4 text-ink-300 transition group-hover:translate-x-0.5 group-hover:text-brand-600" aria-hidden />
                        </span>
                      </div>
                      {(b.status === "DRAFT" || b.status === "PAYMENT_FAILED") && (
                        <p className="mt-2 text-xs font-bold text-accent-600">Complete payment to confirm →</p>
                      )}
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
