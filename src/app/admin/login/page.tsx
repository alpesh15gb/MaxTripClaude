import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { BarChart3, ShieldCheck, ShoppingCart, SlidersHorizontal } from "lucide-react";
import { Logo } from "@/components/logo";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "@/components/admin/login-form";
import { AdminPathProvider } from "@/components/admin/admin-path";
import { adminAppMetadata } from "@/lib/admin/app";
import { adminBase, adminHref } from "@/lib/admin/path";
import { adminNext } from "@/lib/admin/next";

export const generateMetadata = (): Metadata => ({ title: "Admin sign in", robots: { index: false }, ...adminAppMetadata() });

export default async function AdminLoginPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const u = await currentUser();
  const sp = await searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  if (u?.role === "ADMIN") redirect(adminNext(next));

  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      <aside className="hero-mesh relative hidden overflow-hidden lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 h-96 w-96 rounded-full bg-brand-500/30 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-32 left-10 h-96 w-96 rounded-full bg-accent-500/20 blur-3xl" />
        <Logo light tagline suffix="Admin" href={adminHref("/admin/login")} />
        <div className="relative max-w-md">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent-300">Back office</p>
          <h1 className="mt-3 text-4xl font-extrabold leading-tight tracking-tight text-white">Every booking, margin and missed sale — in one calm place.</h1>
          <ul className="mt-8 space-y-4">
            {[
              { icon: BarChart3, t: "Live revenue & margin", d: "Gross bookings, net margin and conversion by day and product." },
              { icon: ShoppingCart, t: "Abandoned-cart recovery", d: "See exactly where shoppers left off and win them back." },
              { icon: SlidersHorizontal, t: "Markups & promo codes", d: "Tune margins per airline, route, city or company in seconds." },
            ].map((x) => (
              <li key={x.t} className="flex gap-3.5">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-accent-200 ring-1 ring-white/15">
                  <x.icon className="h-5 w-5" />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-white">{x.t}</span>
                  <span className="block text-sm text-white/65">{x.d}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative flex items-center gap-2 text-xs text-white/50">
          <ShieldCheck className="h-4 w-4" /> Restricted area. Sign-ins are for MaxTravel staff only.
        </p>
      </aside>

      <main className="flex items-center justify-center px-5 py-12 sm:px-10">
        <div className="w-full max-w-sm">
          <div className="mb-10 lg:hidden">
            <Logo tagline suffix="Admin" href={adminHref("/admin/login")} />
          </div>
          <h2 className="text-2xl font-extrabold tracking-tight text-ink-900">Sign in to the admin panel</h2>
          <p className="mt-1.5 text-sm text-ink-500">Use your MaxTravel staff account.</p>
          <AdminPathProvider base={adminBase()}>
            <LoginForm next={next} />
          </AdminPathProvider>
        </div>
      </main>
    </div>
  );
}
