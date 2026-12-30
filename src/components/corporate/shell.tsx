"use client";
import { OFFER } from "@/lib/site/offer";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  BarChart3,
  Car,
  ChevronDown,
  ClipboardCheck,
  FileText,
  Hotel,
  LayoutDashboard,
  LogOut,
  Luggage,
  Menu,
  Plane,
  Plus,
  Scale,
  ShieldCheck,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { Logo } from "@/components/logo";
import { cn } from "@/lib/format";
import { logoutAction } from "@/app/actions/auth";

type Role = "CORP_ADMIN" | "CORP_APPROVER" | "CORP_TRAVELLER";
interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  roles: Role[];
  badge?: boolean;
}
const ALL: Role[] = ["CORP_ADMIN", "CORP_APPROVER", "CORP_TRAVELLER"];
const NAV: { section?: string; items: NavItem[] }[] = [
  {
    items: [
      { href: "/corporate", label: "Dashboard", icon: LayoutDashboard, roles: ALL },
      { href: "/corporate/approvals", label: "Approvals", icon: ClipboardCheck, roles: ["CORP_ADMIN", "CORP_APPROVER"], badge: true },
      { href: "/corporate/bookings", label: "Bookings", icon: FileText, roles: ["CORP_ADMIN", "CORP_APPROVER"] },
      { href: "/corporate/trips", label: "My trips", icon: Luggage, roles: ALL },
    ],
  },
  {
    section: "Company",
    items: [
      { href: "/corporate/reports", label: "Reports", icon: BarChart3, roles: ["CORP_ADMIN", "CORP_APPROVER"] },
      { href: "/corporate/employees", label: "Employees", icon: Users, roles: ["CORP_ADMIN"] },
      { href: "/corporate/policy", label: "Travel policy", icon: Scale, roles: ALL },
      { href: "/corporate/billing", label: "Billing", icon: Wallet, roles: ["CORP_ADMIN"] },
    ],
  },
];

const BOOK = [
  { href: "/flights", label: "Flights", sub: OFFER.international ? "Domestic & international" : "Across India", icon: Plane, tone: "bg-brand-50 text-brand-600" },
  { href: "/hotels", label: "Hotels", sub: "Stays within policy", icon: Hotel, tone: "bg-accent-50 text-accent-600" },
  { href: "/cabs", label: "Cabs", sub: "Airport & city rides", icon: Car, tone: "bg-emerald-50 text-emerald-600" },
  ...(OFFER.insurance ? [{ href: "/insurance", label: "Insurance", sub: "Cover for trips abroad", icon: ShieldCheck, tone: "bg-sky-50 text-sky-600" }] : []),
];

export interface ShellProps {
  role: Role;
  companyName: string;
  balanceLabel: string;
  balanceValue: string;
  pending: number;
  user: { name: string; email: string };
  children: ReactNode;
}

function useOutsideClose(open: boolean, close: () => void) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close]);
  return ref;
}

function Sidebar({ role, companyName, balanceLabel, balanceValue, pending, onNavigate }: Omit<ShellProps, "children" | "user"> & { onNavigate?: () => void }) {
  const path = usePathname();
  const isActive = (href: string) => (href === "/corporate" ? path === href : path === href || path.startsWith(href + "/"));
  return (
    <div className="flex h-full flex-col">
      <div className="px-5 pt-5">
        <Logo suffix="Business" imgClassName="h-7" href="/corporate" />
      </div>
      <div className="mx-4 mt-5 rounded-2xl border border-ink-100 bg-ink-50/70 p-3.5">
        <p className="truncate text-sm font-bold text-ink-900" title={companyName}>
          {companyName}
        </p>
        <div className="mt-2 flex items-center justify-between gap-2 rounded-xl bg-white px-2.5 py-1.5 ring-1 ring-ink-100">
          <span className="text-[11px] font-semibold uppercase tracking-wide text-ink-500">{balanceLabel}</span>
          <span className="text-sm font-extrabold text-emerald-700 tabular">{balanceValue}</span>
        </div>
      </div>
      <nav className="mt-4 flex-1 overflow-y-auto px-3 pb-6" aria-label="Corporate portal">
        {NAV.map((group, gi) => {
          const items = group.items.filter((i) => i.roles.includes(role));
          if (!items.length) return null;
          return (
            <div key={gi} className={gi ? "mt-6" : ""}>
              {group.section && <p className="mb-1.5 px-3 text-[11px] font-bold uppercase tracking-[0.12em] text-ink-400">{group.section}</p>}
              <ul className="space-y-0.5">
                {items.map((i) => {
                  const active = isActive(i.href);
                  const Icon = i.icon;
                  return (
                    <li key={i.href}>
                      <Link
                        href={i.href}
                        onClick={onNavigate}
                        aria-current={active ? "page" : undefined}
                        className={cn(
                          "group flex h-11 items-center gap-3 rounded-xl px-3 text-sm font-semibold transition",
                          active ? "bg-brand-50 text-brand-700" : "text-ink-600 hover:bg-ink-50 hover:text-ink-900",
                        )}
                      >
                        <Icon className={cn("h-[18px] w-[18px]", active ? "text-brand-600" : "text-ink-400 group-hover:text-ink-600")} />
                        <span className="flex-1">{i.label}</span>
                        {i.badge && pending > 0 && (
                          <span className="grid h-5 min-w-5 place-items-center rounded-full bg-accent-500 px-1.5 text-[11px] font-bold text-white tabular" aria-label={`${pending} pending`}>
                            {pending}
                          </span>
                        )}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </nav>
      <div className="border-t border-ink-100 px-5 py-4 text-xs text-ink-500">
        Need help? <a className="font-semibold text-brand-700 hover:underline" href="mailto:cs@maxtravel.in">cs@maxtravel.in</a>
      </div>
    </div>
  );
}

function BookMenu() {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-glow transition hover:bg-brand-700 active:scale-[0.98]"
      >
        <Plus className="h-4 w-4" />
        <span className="hidden sm:inline">Book travel</span>
        <span className="sm:hidden">Book</span>
        <ChevronDown className={cn("h-4 w-4 transition", open && "rotate-180")} />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-72 animate-fade-up rounded-2xl border border-ink-100 bg-white p-2 shadow-lift">
          {BOOK.map((b) => (
            <Link key={b.href} href={b.href} role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-3 rounded-xl p-2.5 hover:bg-ink-50">
              <span className={cn("grid h-10 w-10 place-items-center rounded-xl", b.tone)}>
                <b.icon className="h-5 w-5" />
              </span>
              <span>
                <span className="block text-sm font-bold text-ink-900">{b.label}</span>
                <span className="block text-xs text-ink-500">{b.sub}</span>
              </span>
            </Link>
          ))}
          <p className="mx-2.5 mb-1 mt-2 border-t border-ink-100 pt-2 text-[11px] leading-relaxed text-ink-500">Corporate fares, your travel policy and company billing apply automatically.</p>
        </div>
      )}
    </div>
  );
}

function UserMenu({ user, role }: { user: ShellProps["user"]; role: Role }) {
  const [open, setOpen] = useState(false);
  const ref = useOutsideClose(open, () => setOpen(false));
  const initials = user.name
    .split(" ")
    .map((p) => p[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();
  const roleLabel = { CORP_ADMIN: "Travel admin", CORP_APPROVER: "Approver", CORP_TRAVELLER: "Traveller" }[role];
  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account menu"
        className="flex h-11 items-center gap-2.5 rounded-xl pl-1 pr-2 transition hover:bg-ink-100"
      >
        <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-xs font-bold text-white">{initials}</span>
        <span className="hidden text-left md:block">
          <span className="block text-sm font-bold leading-tight text-ink-900">{user.name}</span>
          <span className="block text-xs leading-tight text-ink-500">{roleLabel}</span>
        </span>
        <ChevronDown className="hidden h-4 w-4 text-ink-400 md:block" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 z-50 mt-2 w-64 animate-fade-up rounded-2xl border border-ink-100 bg-white p-2 shadow-lift">
          <div className="px-3 py-2.5">
            <p className="text-sm font-bold text-ink-900">{user.name}</p>
            <p className="truncate text-xs text-ink-500">{user.email}</p>
          </div>
          <div className="my-1 border-t border-ink-100" />
          <Link href="/corporate/trips" role="menuitem" onClick={() => setOpen(false)} className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-ink-700 hover:bg-ink-50">
            <Luggage className="h-4 w-4 text-ink-400" /> My trips
          </Link>
          <Link href="/corporate/policy" role="menuitem" onClick={() => setOpen(false)} className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-ink-700 hover:bg-ink-50">
            <Scale className="h-4 w-4 text-ink-400" /> Travel policy
          </Link>
          <form action={logoutAction}>
            <input type="hidden" name="next" value="/corporate/login" />
            <button type="submit" role="menuitem" className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-rose-700 hover:bg-rose-50">
              <LogOut className="h-4 w-4" /> Log out
            </button>
          </form>
        </div>
      )}
    </div>
  );
}

export function PortalShell(p: ShellProps) {
  const [drawer, setDrawer] = useState(false);
  const path = usePathname();
  useEffect(() => setDrawer(false), [path]);
  useEffect(() => {
    document.body.style.overflow = drawer ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [drawer]);
  return (
    <div className="min-h-dvh bg-ink-50 lg:pl-[17rem]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[17rem] border-r border-ink-100 bg-white lg:block">
        <Sidebar {...p} />
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation">
          <button type="button" aria-label="Close menu" className="absolute inset-0 bg-ink-950/40 backdrop-blur-[2px]" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 w-[17.5rem] max-w-[85vw] animate-fade-up bg-white shadow-lift">
            <button type="button" onClick={() => setDrawer(false)} aria-label="Close menu" className="absolute right-3 top-4 grid h-10 w-10 place-items-center rounded-xl text-ink-500 hover:bg-ink-100">
              <X className="h-5 w-5" />
            </button>
            <Sidebar {...p} onNavigate={() => setDrawer(false)} />
          </div>
        </div>
      )}
      <header className="sticky top-0 z-20 border-b border-ink-100 bg-white/85 backdrop-blur-md">
        <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-10">
          <button type="button" onClick={() => setDrawer(true)} aria-label="Open menu" className="grid h-11 w-11 place-items-center rounded-xl text-ink-700 hover:bg-ink-100 lg:hidden">
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex-1 lg:hidden">
            <p className="truncate text-sm font-bold text-ink-900">{p.companyName}</p>
            <p className="truncate text-xs text-ink-500">
              {p.balanceLabel}: <span className="font-semibold text-emerald-700">{p.balanceValue}</span>
            </p>
          </div>
          <div className="hidden flex-1 lg:block" />
          <BookMenu />
          <UserMenu user={p.user} role={p.role} />
        </div>
      </header>
      <main className="mx-auto w-full max-w-[1280px] px-4 py-6 sm:px-6 sm:py-8 lg:px-10">{p.children}</main>
    </div>
  );
}
