"use client";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { Luggage } from "lucide-react";
import { cn } from "@/lib/format";
import { PRODUCTS } from "./nav";
import { ProductIcon } from "./product-icon";

const ALWAYS = ["/", "/trips", "/account", "/login", "/signup"];

function Bar() {
  const pathname = usePathname();
  const sp = useSearchParams();
  const product = PRODUCTS.find((p) => p.href === pathname);
  // Results, checkout and booking pages have their own sticky actions, so the tab bar steps aside there.
  const show = ALWAYS.includes(pathname) || (!!product && sp.size === 0);
  if (!show) return null;
  const items = [...PRODUCTS.map((p) => ({ key: p.key as string, label: p.label, href: p.href })), { key: "trips", label: "Trips", href: "/trips" }];
  return (
    <>
      <div className="h-[calc(4rem+env(safe-area-inset-bottom))] md:hidden" aria-hidden />
      <nav
        aria-label="Primary"
        data-tab-bar
        className="fixed inset-x-0 bottom-0 z-40 border-t border-ink-100 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur-md md:hidden"
      >
        <ul className={cn("grid h-16", items.length === 5 ? "grid-cols-5" : "grid-cols-4")}>
          {items.map((it) => {
            const active = it.href === "/trips" ? pathname.startsWith("/trips") : pathname.startsWith(it.href);
            return (
              <li key={it.key}>
                <Link
                  href={it.href}
                  aria-current={active ? "page" : undefined}
                  className={cn("flex h-full flex-col items-center justify-center gap-1 text-[11px] font-semibold", active ? "text-brand-700" : "text-ink-500")}
                >
                  <span className={cn("grid h-7 w-12 place-items-center rounded-full transition", active && "bg-brand-50")}>
                    {it.key === "trips" ? <Luggage className="h-5 w-5" aria-hidden /> : <ProductIcon product={it.key} className="h-5 w-5" />}
                  </span>
                  {it.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </>
  );
}

export function MobileTabBar() {
  return (
    <Suspense fallback={null}>
      <Bar />
    </Suspense>
  );
}
