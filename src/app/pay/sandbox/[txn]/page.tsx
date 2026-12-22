import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FlaskConical, Lock, ShieldCheck, BadgeCheck } from "lucide-react";
import { db } from "@/lib/db";
import { paymentMode, supplierIsLive } from "@/lib/payments";
import { canEditBooking } from "@/app/actions/booking";
import { LogoMark } from "@/components/logo";
import { PRODUCT_ICON } from "@/components/booking/itinerary-summary";
import { money, money2 } from "@/lib/format";
import { SandboxCheckout } from "./sandbox-checkout";

export const metadata: Metadata = { title: "Secure payment (sandbox)", robots: { index: false } };

export default async function SandboxPayPage({ params }: { params: Promise<{ txn: string }> }) {
  const { txn } = await params;
  const pay = await db.payment.findUnique({ where: { merchantTxnId: txn }, include: { booking: true } });
  if (!pay || pay.provider !== "MOCK" || paymentMode() !== "MOCK" || supplierIsLive() || !(await canEditBooking(pay.booking))) notFound();
  const b = pay.booking;
  const Icon = PRODUCT_ICON[b.product as keyof typeof PRODUCT_ICON] ?? ShieldCheck;

  return (
    <div className="min-h-dvh bg-gradient-to-b from-ink-100 to-ink-50">
      <div className="bg-amber-400 px-4 py-2 text-center text-sm font-bold text-amber-950">
        <FlaskConical className="mr-1.5 inline h-4 w-4 align-[-3px]" />
        Sandbox payment · no money will be charged
      </div>
      <div className="mx-auto max-w-4xl px-4 py-8 sm:py-14">
        <div className="mb-6 flex items-center justify-between">
          <p className="flex items-center gap-2 text-sm font-semibold text-ink-600">
            <Lock className="h-4 w-4 text-emerald-600" /> Secure checkout
          </p>
          <p className="text-sm font-bold tracking-tight text-ink-500">
            Razor<span className="text-brand-600">pay</span> <span className="ml-1 rounded bg-ink-200 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-ink-600">Test mode</span>
          </p>
        </div>
        <div className="grid overflow-hidden rounded-3xl bg-white shadow-lift md:grid-cols-[1fr_1.15fr]">
          {/* Order */}
          <div className="hero-mesh relative p-6 text-white sm:p-8">
            <div className="flex items-center gap-3">
              <LogoMark light className="h-10 w-10" />
              <div>
                <p className="text-xs text-white/60">Paying</p>
                <p className="font-bold">Max Travel</p>
              </div>
            </div>
            <p className="mt-8 text-xs font-semibold uppercase tracking-[0.14em] text-white/60">Amount due</p>
            <p className="mt-1 text-4xl font-extrabold tracking-tight tabular">{money2(pay.amount)}</p>
            <div className="mt-8 rounded-2xl bg-white/10 p-4 ring-1 ring-white/15">
              <div className="flex items-start gap-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/15">
                  <Icon className="h-5 w-5" />
                </span>
                <div className="min-w-0">
                  <p className="font-semibold leading-snug">{b.title}</p>
                  {b.subtitle && <p className="mt-0.5 text-sm text-white/70">{b.subtitle}</p>}
                  <p className="mt-2 text-xs text-white/60">Booking ref {b.ref}</p>
                </div>
              </div>
            </div>
            <dl className="mt-6 space-y-1.5 text-xs text-white/60">
              <div className="flex justify-between">
                <dt>Transaction</dt>
                <dd className="font-mono">{pay.merchantTxnId}</dd>
              </div>
              {b.contactEmail && (
                <div className="flex justify-between gap-4">
                  <dt>Receipt to</dt>
                  <dd className="truncate">{b.contactEmail}</dd>
                </div>
              )}
            </dl>
          </div>
          {/* Method */}
          <div className="p-6 sm:p-8">
            {pay.status === "INITIATED" ? (
              <>
                <h1 className="mb-5 text-lg font-bold text-ink-900">Choose a payment method</h1>
                <SandboxCheckout txn={pay.merchantTxnId} amountLabel={money(pay.amount)} />
              </>
            ) : (
              <div className="flex h-full flex-col items-center justify-center py-10 text-center">
                <span className="grid h-14 w-14 place-items-center rounded-2xl bg-emerald-50 text-emerald-600">
                  <BadgeCheck className="h-7 w-7" />
                </span>
                <h1 className="mt-4 text-lg font-bold text-ink-900">{pay.status === "SUPERSEDED" ? "Your booking changed after this payment was started" : `This payment is already ${pay.status === "CAPTURED_MISMATCH" ? "closed" : pay.status.toLowerCase()}`}</h1>
                <p className="mt-1 text-sm text-ink-500">{pay.status === "SUPERSEDED" ? "Go back to checkout to pay the new total." : "There's nothing more to do here."}</p>
                <Link href={`/${pay.status === "SUPERSEDED" ? "checkout" : "booking"}/${b.id}`} className="mt-5 inline-flex h-11 items-center rounded-xl bg-brand-600 px-5 text-sm font-semibold text-white">
                  {pay.status === "SUPERSEDED" ? "Back to checkout" : "View booking"}
                </Link>
              </div>
            )}
          </div>
        </div>
        <p className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-ink-500">
          <ShieldCheck className="h-4 w-4" /> 256-bit encrypted · PCI DSS compliant gateway · This is a test environment
        </p>
        <p className="mt-2 text-center text-xs">
          <Link href={`/checkout/${b.id}`} className="font-semibold text-ink-500 underline-offset-2 hover:text-ink-800 hover:underline">
            Cancel and return to MaxTravel
          </Link>
        </p>
      </div>
    </div>
  );
}
