"use client";

// Shown if anything on a hotel's page fails while rendering, instead of the bare "Application error" screen.
import Link from "next/link";
import { useEffect } from "react";

export default function HotelError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("[hotel-page]", error.digest ?? "", error.message);
  }, [error]);
  return (
    <div className="min-h-dvh bg-ink-50 pb-16">
      <div className="container-page pt-10">
        <section className="mx-auto max-w-lg rounded-2xl border border-ink-100 bg-white p-6 text-center shadow-soft sm:p-8">
          <h1 className="text-xl font-extrabold tracking-tight text-ink-900">This hotel isn&apos;t loading right now</h1>
          <p className="mt-2 text-sm leading-relaxed text-ink-600">Something went wrong while showing this hotel. Please try again, or look at other stays.</p>
          <div className="mt-6 flex flex-col justify-center gap-2 sm:flex-row">
            <button type="button" onClick={reset} className="flex h-11 items-center justify-center rounded-xl bg-brand-600 px-5 font-semibold text-white hover:bg-brand-700">
              Try again
            </button>
            <Link href="/hotels" className="flex h-11 items-center justify-center rounded-xl border border-ink-200 px-5 font-semibold text-ink-700 hover:border-brand-300">
              Search hotels
            </Link>
          </div>
          {error.digest && <p className="mt-4 text-xs text-ink-400">Reference: {error.digest}</p>}
        </section>
      </div>
    </div>
  );
}
