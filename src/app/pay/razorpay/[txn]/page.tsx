import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { Lock, ShieldCheck } from "lucide-react";
import { appUrl, canAccessBooking } from "@/app/actions/booking";
import { LogoMark } from "@/components/logo";
import { checkoutOptions, razorpayTestMode } from "@/lib/payments/razorpay";
import { money2 } from "@/lib/format";
import { BRAND } from "@/lib/brand";
import { RazorpayCheckout } from "./razorpay-checkout";

export const metadata: Metadata = { title: "Secure payment", robots: { index: false } };

export default async function RazorpayPayPage({ params }: { params: Promise<{ txn: string }> }) {
  const { txn } = await params;
  const opts = await checkoutOptions(txn);
  if (!opts || !(await canAccessBooking(opts.pay.booking))) notFound();
  const b = opts.pay.booking;
  if (opts.pay.status === "SUCCESS" || b.status === "CONFIRMED") redirect(`/booking/${b.id}`);
  // A payment that no longer fits the booking (or was closed) must not be paid: start again from checkout.
  if (!["INITIATED", "FAILED"].includes(opts.pay.status)) redirect(`/checkout/${b.id}`);
  const base = await appUrl();

  return (
    <div className="min-h-dvh bg-gradient-to-b from-ink-100 to-ink-50">
      {razorpayTestMode() && <div className="bg-amber-400 px-4 py-2 text-center text-sm font-bold text-amber-950">Razorpay test mode · no money will be charged</div>}
      <div className="mx-auto max-w-lg px-4 py-10 sm:py-16">
        <div className="rounded-3xl bg-white p-6 shadow-lift sm:p-8">
          <div className="flex items-center gap-3">
            <LogoMark className="h-10 w-10" />
            <div>
              <p className="text-xs text-ink-500">Paying</p>
              <p className="font-bold text-ink-900">{BRAND.name}</p>
            </div>
          </div>
          <p className="mt-6 text-xs font-semibold uppercase tracking-[0.14em] text-ink-500">Amount due</p>
          <p className="mt-1 text-4xl font-extrabold tracking-tight text-ink-900 tabular">{money2(opts.pay.amount)}</p>
          <p className="mt-3 font-semibold text-ink-800">{b.title}</p>
          <p className="text-sm text-ink-500">Booking ref {b.ref}</p>
          <RazorpayCheckout
            options={{
              key: opts.keyId,
              order_id: opts.orderId,
              amount: opts.amountPaise,
              currency: "INR",
              name: BRAND.name,
              description: `${b.title} (${b.ref})`.slice(0, 250),
              prefill: { name: b.contactName ?? "", email: b.contactEmail ?? "", contact: b.contactPhone ? `+91${b.contactPhone.replace(/\D/g, "").slice(-10)}` : "" },
              notes: { booking: b.ref },
              theme: { color: "#5c31ee" },
              callback_url: `${base}/api/payments/callback`,
              redirect: true,
            }}
            backHref={`/checkout/${b.id}`}
          />
          <p className="mt-6 flex items-center justify-center gap-1.5 text-xs text-ink-500">
            <Lock className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> Card, UPI and net banking secured by Razorpay
          </p>
        </div>
        <p className="mt-4 text-center text-sm">
          <Link href={`/checkout/${b.id}`} className="inline-flex items-center gap-1.5 font-semibold text-ink-600 hover:text-brand-700">
            <ShieldCheck className="h-4 w-4" aria-hidden /> Back to checkout
          </Link>
        </p>
      </div>
    </div>
  );
}
