"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChevronDown, Luggage, Menu } from "lucide-react";
import { cn } from "@/lib/format";
import { ENQUIRIES } from "./nav";
import { ProductIcon } from "./product-icon";

/** Below 1280px the header has no room for every link, so the rest sit behind "More". */
export function MoreMenu({ dark }: { dark: boolean }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);
  const items = [...ENQUIRIES.map((e) => ({ href: e.href, label: e.label, icon: <ProductIcon product={e.key} className="h-4 w-4" /> })), { href: "/trips", label: "My trips", icon: <Luggage className="h-4 w-4" aria-hidden /> }];
  return (
    <div className="relative xl:hidden" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition",
          dark ? "text-white/85 hover:bg-white/10 hover:text-white" : "text-ink-700 hover:bg-ink-100",
        )}
      >
        <Menu className="h-4 w-4 md:hidden" aria-hidden />
        <span className="sr-only md:not-sr-only">More</span>
        <ChevronDown className={cn("hidden h-4 w-4 transition md:block", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 w-56 overflow-hidden rounded-2xl border border-ink-100 bg-white p-1.5 shadow-lift">
          {items.map((i) => (
            <Link
              key={i.href}
              href={i.href}
              role="menuitem"
              className={cn("flex h-11 items-center gap-2.5 rounded-xl px-3 text-sm font-semibold text-ink-700 hover:bg-ink-50", pathname.startsWith(i.href) && "bg-brand-50 text-brand-700")}
            >
              <span className="text-brand-600">{i.icon}</span>
              {i.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}
