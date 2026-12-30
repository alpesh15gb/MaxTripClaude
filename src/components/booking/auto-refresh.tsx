"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Re-renders the server page every few seconds while a payment/ticket is being confirmed. With `check`,
 * that address is asked to look the payment up first.
 */
export function AutoRefresh({ seconds = 5, max = 24, check }: { seconds?: number; max?: number; check?: string }) {
  const router = useRouter();
  useEffect(() => {
    let n = 0;
    let asking = false;
    const t = setInterval(() => {
      if (++n > max) return clearInterval(t);
      // Quick for the first two minutes, then every half minute: some confirmations take longer than that.
      if (n > 24 && n % 6) return;
      if (!check) return router.refresh();
      if (asking) return;
      asking = true;
      void fetch(check, { method: "POST" })
        .catch(() => {})
        .finally(() => {
          asking = false;
          router.refresh();
        });
    }, seconds * 1000);
    return () => clearInterval(t);
  }, [router, seconds, max, check]);
  return null;
}
