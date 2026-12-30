"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import {
  BadgePercent,
  Building2,
  ChevronDown,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  MessageCircle,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  Ticket,
  Users,
  X,
} from "lucide-react";
import { useAdminHref } from "@/components/admin/admin-path";
import "@/components/admin/install-app"; // listens for Chrome's offer from the first page on
import { Logo } from "@/components/logo";
import { cn } from "@/lib/format";
import { logoutAction } from "@/app/actions/auth";

interface Counts {
  pendingCompanies: number;
  abandonedToday: number;
  attention: number;
  pendingApproval: number;
  newEnquiries: number;
  waitingChats: number;
}

type NavItem = { href: string; label: string; icon: typeof LayoutDashboard; count?: number; tone?: "accent" | "rose" | "amber"; hint?: string };

function navGroups(c: Counts, adminHref: (path: string) => string): { title: string; items: NavItem[] }[] {
  return [
    {
      title: "Overview",
      items: [
        { href: adminHref("/admin"), label: "Dashboard", icon: LayoutDashboard },
        { href: adminHref("/admin/bookings"), label: "Bookings", icon: Ticket, count: c.attention, tone: "rose", hint: "need attention" },
        { href: adminHref("/admin/chats"), label: "Chats", icon: MessageCircle, count: c.waitingChats, tone: "rose", hint: "waiting for a reply" },
        { href: adminHref("/admin/enquiries"), label: "Enquiries", icon: Inbox, count: c.newEnquiries, tone: "accent", hint: "new" },
        { href: adminHref("/admin/funnels"), label: "Abandoned carts", icon: ShoppingCart, count: c.abandonedToday, tone: "accent", hint: "abandoned today" },
      ],
    },
    {
      title: "Revenue",
      items: [
        { href: adminHref("/admin/promos"), label: "Promo codes", icon: BadgePercent },
        { href: adminHref("/admin/markups"), label: "Margins & markups", icon: SlidersHorizontal },
        { href: adminHref("/admin/insurance"), label: "Insurance rates", icon: ShieldCheck },
      ],
    },
    {
      title: "Accounts",
      items: [
        { href: adminHref("/admin/customers"), label: "Customers", icon: Users },
        { href: adminHref("/admin/corporates"), label: "Corporates", icon: Building2, count: c.pendingCompanies, tone: "amber", hint: "pending approval" },
      ],
    },
    { title: "System", items: [{ href: adminHref("/admin/settings"), label: "Settings", icon: Settings }] },
  ];
}

function Sidebar({ counts, onNavigate }: { counts: Counts; onNavigate?: () => void }) {
  const path = usePathname();
  const adminHref = useAdminHref();
  const home = adminHref("/admin");
  // While the server draws the page, the address can still be the one the middleware passed on.
  const here = path === "/admin" || path.startsWith("/admin/") ? adminHref(path) : path;
  const active = (href: string) => (href === home ? here === home : here === href || here.startsWith(href + "/"));
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Logo light suffix="Admin" imgClassName="h-7" href={adminHref("/admin")} />
      </div>
      <nav className="scrollbar-none flex-1 overflow-y-auto px-3 pb-6 pt-2" aria-label="Admin">
        {navGroups(counts, adminHref).map((g) => (
          <div key={g.title} className="mt-5 first:mt-2">
            <p className="px-3 pb-2 text-[11px] font-bold uppercase tracking-[0.14em] text-ink-500">{g.title}</p>
            <ul className="space-y-0.5">
              {g.items.map((it) => {
                const on = active(it.href);
                const Icon = it.icon;
                return (
                  <li key={it.href}>
                    <Link
                      href={it.href}
                      onClick={onNavigate}
                      aria-current={on ? "page" : undefined}
                      className={cn(
                        "group relative flex h-10 items-center gap-3 rounded-xl px-3 text-sm font-medium transition",
                        on ? "bg-white/10 text-white" : "text-ink-300 hover:bg-white/5 hover:text-white",
                      )}
                    >
                      {on && <span className="absolute inset-y-2 left-0 w-1 rounded-r-full bg-accent-400" />}
                      <Icon className={cn("h-[18px] w-[18px] shrink-0", on ? "text-accent-300" : "text-ink-400 group-hover:text-ink-200")} />
                      <span className="flex-1 truncate">{it.label}</span>
                      {!!it.count && (
                        <span
                          title={`${it.count} ${it.hint ?? ""}`}
                          className={cn(
                            "min-w-6 rounded-full px-1.5 py-0.5 text-center text-[11px] font-bold tabular",
                            it.tone === "rose" ? "bg-rose-500/20 text-rose-200" : it.tone === "amber" ? "bg-amber-400/20 text-amber-200" : "bg-accent-500/20 text-accent-200",
                          )}
                        >
                          {it.count}
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>
      <div className="m-3 rounded-2xl bg-gradient-to-br from-brand-600/30 to-accent-500/10 p-4 ring-1 ring-white/10">
        <p className="text-xs font-semibold text-white">Need a quick view?</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-300">Search any booking ref, PNR, email or phone from the top bar.</p>
      </div>
    </div>
  );
}

export function AdminShell({ user, counts, children }: { user: { name: string; email: string }; counts: Counts; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const adminHref = useAdminHref();
  const path = usePathname();
  useEffect(() => setOpen(false), [path]);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  const initials = user.name
    .split(" ")
    .map((s) => s[0])
    .slice(0, 2)
    .join("")
    .toUpperCase();

  return (
    <div className="min-h-dvh bg-ink-50 lg:flex">
      {/* Desktop sidebar */}
      <aside className="hidden w-64 shrink-0 bg-ink-950 lg:block">
        <div className="sticky top-0 h-dvh">
          <Sidebar counts={counts} />
        </div>
      </aside>

      {/* Mobile drawer */}
      <div className={cn("fixed inset-0 z-50 lg:hidden", open ? "" : "pointer-events-none")} aria-hidden={!open}>
        <div className={cn("absolute inset-0 bg-ink-950/60 backdrop-blur-sm transition-opacity", open ? "opacity-100" : "opacity-0")} onClick={() => setOpen(false)} />
        <aside className={cn("absolute inset-y-0 left-0 w-72 max-w-[85vw] bg-ink-950 shadow-lift transition-transform duration-200", open ? "translate-x-0" : "-translate-x-full")}>
          <button onClick={() => setOpen(false)} className="absolute right-3 top-3 grid h-10 w-10 place-items-center rounded-xl text-ink-300 hover:bg-white/10" aria-label="Close menu">
            <X className="h-5 w-5" />
          </button>
          <Sidebar counts={counts} onNavigate={() => setOpen(false)} />
        </aside>
      </div>

      <div className="min-w-0 flex-1">
        <header className="sticky top-0 z-20 border-b border-ink-100 bg-white/85 backdrop-blur-md">
          <div className="flex h-16 items-center gap-3 px-4 sm:px-6 lg:px-8">
            <button onClick={() => setOpen(true)} className="grid h-11 w-11 place-items-center rounded-xl text-ink-600 hover:bg-ink-100 lg:hidden" aria-label="Open menu">
              <Menu className="h-5 w-5" />
            </button>
            <form action={adminHref("/admin/bookings")} method="get" role="search" className="relative max-w-xl flex-1">
              <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
              <label htmlFor="admin-q" className="sr-only">
                Search bookings
              </label>
              <input
                id="admin-q"
                name="q"
                placeholder="Search ref, PNR, email, phone…"
                className="h-11 w-full rounded-xl border border-transparent bg-ink-50 pl-10 pr-16 text-sm text-ink-900 placeholder:text-ink-400 transition focus:border-brand-400 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/15"
              />
              <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-md border border-ink-200 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-ink-400 sm:block">Enter</kbd>
            </form>
            <details className="group relative ml-auto">
              <summary className="flex h-11 cursor-pointer list-none items-center gap-2.5 rounded-xl pl-1 pr-2 hover:bg-ink-100 [&::-webkit-details-marker]:hidden">
                <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-brand-500 to-brand-700 text-xs font-bold text-white">{initials}</span>
                <span className="hidden text-left sm:block">
                  <span className="block text-sm font-semibold leading-tight text-ink-900">{user.name}</span>
                  <span className="block text-xs leading-tight text-ink-500">Administrator</span>
                </span>
                <ChevronDown className="hidden h-4 w-4 text-ink-400 transition group-open:rotate-180 sm:block" />
              </summary>
              <div className="absolute right-0 mt-2 w-64 rounded-2xl border border-ink-100 bg-white p-2 shadow-lift">
                <div className="px-3 py-2">
                  <p className="text-sm font-semibold text-ink-900">{user.name}</p>
                  <p className="truncate text-xs text-ink-500">{user.email}</p>
                </div>
                <div className="my-1 h-px bg-ink-100" />
                <Link href={adminHref("/admin/settings")} className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm text-ink-700 hover:bg-ink-50">
                  <Settings className="h-4 w-4 text-ink-400" /> Settings
                </Link>
                <Link href="/" className="flex h-10 items-center gap-2.5 rounded-xl px-3 text-sm text-ink-700 hover:bg-ink-50">
                  <Search className="h-4 w-4 text-ink-400" /> View customer site
                </Link>
                <form action={logoutAction}>
                  <input type="hidden" name="next" value={adminHref("/admin/login")} />
                  <button type="submit" className="flex h-10 w-full items-center gap-2.5 rounded-xl px-3 text-sm font-medium text-rose-600 hover:bg-rose-50">
                    <LogOut className="h-4 w-4" /> Log out
                  </button>
                </form>
              </div>
            </details>
          </div>
        </header>
        <main className="px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
