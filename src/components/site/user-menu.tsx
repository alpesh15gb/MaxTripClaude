"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Briefcase, ChevronDown, LayoutDashboard, LogOut, Luggage, UserRound } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { cn } from "@/lib/format";
import type { HeaderUser } from "./header-shell";

export function UserMenu({ user, dark }: { user: HeaderUser | null; dark: boolean }) {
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

  if (!user) {
    const next = pathname && pathname !== "/login" && pathname !== "/signup" ? `?next=${encodeURIComponent(pathname)}` : "";
    return (
      <Link
        href={`/login${next}`}
        className={cn(
          "inline-flex h-10 items-center gap-2 rounded-xl px-4 text-sm font-semibold transition",
          dark ? "bg-white text-ink-900 hover:bg-white/90" : "bg-brand-600 text-white shadow-glow hover:bg-brand-700",
        )}
      >
        <UserRound className="h-4 w-4" aria-hidden />
        Log in
      </Link>
    );
  }

  const initials = user.name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((s) => s[0]?.toUpperCase())
    .join("");
  const first = user.name.split(" ")[0];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        className={cn(
          "flex h-10 items-center gap-2 rounded-full py-1 pl-1 pr-2.5 text-sm font-semibold transition",
          dark ? "text-white hover:bg-white/10" : "text-ink-800 hover:bg-ink-100",
        )}
      >
        <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-brand-400 to-brand-700 text-xs font-bold text-white">{initials || "U"}</span>
        <span className="hidden max-w-28 truncate sm:inline">{first}</span>
        <ChevronDown className={cn("h-4 w-4 opacity-70 transition", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 w-64 origin-top-right animate-fade-up overflow-hidden rounded-2xl border border-ink-100 bg-white p-1.5 shadow-lift">
          <div className="px-3 py-2.5">
            <p className="truncate text-sm font-bold text-ink-900">{user.name}</p>
            <p className="truncate text-xs text-ink-500">{user.email}</p>
            {user.companyName && <p className="mt-1 truncate text-xs font-semibold text-accent-600">{user.companyName}</p>}
          </div>
          <div className="my-1 h-px bg-ink-100" />
          <MenuLink href="/trips" icon={<Luggage className="h-4 w-4" />}>My trips</MenuLink>
          <MenuLink href="/account" icon={<UserRound className="h-4 w-4" />}>Account</MenuLink>
          {user.corporate && <MenuLink href="/corporate" icon={<Briefcase className="h-4 w-4" />}>Corporate portal</MenuLink>}
          {user.adminHref && <MenuLink href={user.adminHref} icon={<LayoutDashboard className="h-4 w-4" />}>Admin panel</MenuLink>}
          <div className="my-1 h-px bg-ink-100" />
          <form action={logoutAction}>
            <input type="hidden" name="next" value="/" />
            <button type="submit" role="menuitem" className="flex h-11 w-full items-center gap-3 rounded-xl px-3 text-sm font-semibold text-rose-600 hover:bg-rose-50">
              <LogOut className="h-4 w-4" aria-hidden />
              Log out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

function MenuLink({ href, icon, children }: { href: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <Link href={href} role="menuitem" className="flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold text-ink-700 hover:bg-ink-50 hover:text-ink-900">
      <span className="text-ink-400">{icon}</span>
      {children}
    </Link>
  );
}
