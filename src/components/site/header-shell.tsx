"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Briefcase, Luggage } from "lucide-react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/format";
import { ENQUIRIES, PRODUCTS } from "./nav";
import { ProductIcon } from "./product-icon";
import { UserMenu } from "./user-menu";
import { MoreMenu } from "./more-menu";

export interface HeaderUser {
  name: string;
  email: string;
  role: string;
  corporate: boolean;
  /** Only filled in for admins, so the panel's address never reaches anyone else. */
  adminHref?: string;
  companyName: string | null;
}

export function HeaderShell({ user }: { user: HeaderUser | null }) {
  const pathname = usePathname();
  const onHome = pathname === "/";
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 24);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  // On the home page the header floats over the dark hero until the shopper scrolls.
  const dark = onHome && !scrolled;

  return (
    <header
      className={cn(
        "sticky top-0 z-40 transition-colors duration-200",
        dark ? "bg-transparent" : "border-b border-ink-100 bg-white/90 backdrop-blur-md",
        onHome && "-mb-16",
      )}
    >
      <div className="container-page flex h-16 items-center gap-4">
        <Logo light={dark} className="shrink-0" />

        <nav aria-label="Products" className="ml-4 hidden xl:ml-6 items-center gap-1 md:flex">
          {[...PRODUCTS, ...ENQUIRIES].map((p, i) => {
            const active = pathname.startsWith(p.href);
            const extra = i >= PRODUCTS.length;
            return (
              <Link
                key={p.key}
                href={p.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "h-10 items-center gap-2 rounded-xl px-3 text-sm font-semibold transition xl:px-3.5",
                  extra ? "hidden xl:inline-flex" : "inline-flex",
                  dark
                    ? active
                      ? "bg-white/15 text-white"
                      : "text-white/80 hover:bg-white/10 hover:text-white"
                    : active
                      ? "bg-brand-50 text-brand-700"
                      : "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
                )}
              >
                <ProductIcon product={p.key} className="h-4 w-4" />
                {p.label}
              </Link>
            );
          })}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          {user?.corporate && (
            <Link
              href="/corporate"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-full px-3 text-xs font-bold",
                dark ? "bg-accent-500/90 text-white hover:bg-accent-500" : "bg-accent-50 text-accent-700 ring-1 ring-accent-200 hover:bg-accent-100",
              )}
            >
              <Briefcase className="h-3.5 w-3.5" aria-hidden />
              Corporate
            </Link>
          )}
          <Link
            href="/trips"
            className={cn(
              "hidden h-10 items-center gap-2 rounded-xl px-3.5 text-sm font-semibold transition xl:inline-flex",
              dark ? "text-white/85 hover:bg-white/10 hover:text-white" : "text-ink-700 hover:bg-ink-100",
              pathname.startsWith("/trips") && (dark ? "bg-white/15" : "bg-ink-100"),
            )}
          >
            <Luggage className="h-4 w-4" aria-hidden />
            My trips
          </Link>
          <MoreMenu dark={dark} />
          <UserMenu user={user} dark={dark} />
        </div>
      </div>
    </header>
  );
}
