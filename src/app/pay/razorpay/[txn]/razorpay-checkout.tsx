"use client";
import { useEffect, useState } from "react";
import { AlertCircle } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";

type Options = Record<string, unknown> & { key: string; order_id: string };
type RazorpayCtor = new (o: Record<string, unknown>) => { open(): void; on(ev: string, cb: (r: unknown) => void): void };
declare global {
  interface Window {
    Razorpay?: RazorpayCtor;
  }
}

const SRC = "https://checkout.razorpay.com/v1/checkout.js";

function loadScript(): Promise<RazorpayCtor> {
  if (window.Razorpay) return Promise.resolve(window.Razorpay);
  return new Promise((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SRC;
    s.async = true;
    s.onload = () => (window.Razorpay ? resolve(window.Razorpay) : reject(new Error("Razorpay did not load")));
    s.onerror = () => reject(new Error("Razorpay did not load"));
    document.body.appendChild(s);
  });
}

export function RazorpayCheckout({ options, backHref }: { options: Options; backHref: string }) {
  const [state, setState] = useState<"loading" | "open" | "closed" | "error">("loading");

  function open() {
    setState("loading");
    loadScript()
      .then((Rzp) => {
        const rzp = new Rzp({ ...options, modal: { ondismiss: () => setState("closed"), confirm_close: true } });
        rzp.open();
        setState("open");
      })
      .catch(() => setState("error"));
  }

  useEffect(open, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="mt-6">
      {state === "error" && (
        <p className="mb-3 flex items-start gap-2 rounded-xl bg-rose-50 p-3 text-sm text-rose-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> Razorpay&apos;s payment window didn&apos;t load. Check your connection and try again.
        </p>
      )}
      {state === "closed" && <p className="mb-3 text-sm text-ink-600">You closed the payment window. Nothing was charged.</p>}
      <button
        type="button"
        onClick={open}
        disabled={state === "loading" || state === "open"}
        className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-4 font-semibold text-white transition hover:bg-brand-700 disabled:opacity-70"
      >
        {state === "loading" || state === "open" ? (
          <>
            <Spinner className="h-4 w-4" /> {state === "loading" ? "Opening Razorpay…" : "Complete payment in the Razorpay window"}
          </>
        ) : (
          "Pay now"
        )}
      </button>
      {state === "closed" && (
        <a href={backHref} className="mt-2 block text-center text-sm font-semibold text-ink-600 hover:text-brand-700">
          Change something first
        </a>
      )}
    </div>
  );
}
