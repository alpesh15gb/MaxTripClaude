import { gatewayName } from "@/lib/payments/names";
import { paymentMode } from "@/lib/payments/real-money";
import type { Metadata } from "next";
import Link from "next/link";
import { Briefcase, ChevronRight, Headset, LayoutDashboard, LogOut, Luggage, Mail, Phone, ShieldCheck, Trash2, Users } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { removeSavedTravellerAction } from "@/app/actions/account";
import { savedTravellers } from "@/lib/saved-travellers";
import { otpLoginEnabled } from "@/lib/otp-login";
import { PhoneForm } from "./phone-form";
import { Card } from "@/components/ui";
import { requireCustomer, CORP_ROLES, type Role } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDate, money } from "@/lib/format";
import { getSettings } from "@/lib/pricing";
import { adminHref } from "@/lib/admin/path";

export const metadata: Metadata = { title: "Account", robots: { index: false, follow: true } };

const ROLE_LABEL: Record<string, string> = {
  CUSTOMER: "Traveller",
  ADMIN: "MaxTravel admin",
  CORP_ADMIN: "Corporate admin",
  CORP_APPROVER: "Corporate approver",
  CORP_TRAVELLER: "Corporate traveller",
};

export default async function AccountPage() {
  const user = await requireCustomer("/account");
  const [stats, settings, saved] = await Promise.all([
    db.booking.aggregate({ where: { OR: [{ userId: user.id }, { travellerUserId: user.id }], status: "CONFIRMED" }, _count: true, _sum: { total: true } }),
    getSettings(),
    savedTravellers(user.id),
  ]);
  const initials = user.name.split(/\s+/).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  const corporate = CORP_ROLES.includes(user.role as Role);

  return (
    <div className="container-page max-w-3xl py-8 sm:py-10">
      <h1 className="text-2xl font-extrabold tracking-tight text-ink-900 sm:text-3xl">Account</h1>

      <Card className="mt-6 overflow-hidden">
        <div className="hero-mesh flex items-center gap-4 p-6 text-white">
          <span className="grid h-16 w-16 shrink-0 place-items-center rounded-2xl bg-white/15 text-xl font-extrabold ring-1 ring-white/25">{initials}</span>
          <div className="min-w-0">
            <p className="truncate text-xl font-extrabold">{user.name}</p>
            <p className="text-sm text-white/75">
              {ROLE_LABEL[user.role] ?? user.role}
              {user.company ? ` · ${user.company.name}` : ""} · Member since {fmtDate(user.createdAt, { month: "short", year: "numeric" })}
            </p>
          </div>
        </div>
        <dl className="grid divide-y divide-ink-100 sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <div className="flex items-center gap-3 p-5">
            <Mail className="h-5 w-5 text-ink-400" aria-hidden />
            <div className="min-w-0">
              <dt className="text-xs font-semibold uppercase tracking-wider text-ink-500">Email</dt>
              <dd className="truncate text-sm font-semibold text-ink-900">{user.email}</dd>
            </div>
          </div>
          <div className="flex items-center gap-3 p-5">
            <Phone className="h-5 w-5 text-ink-400" aria-hidden />
            <div>
              <dt className="text-xs font-semibold uppercase tracking-wider text-ink-500">Mobile</dt>
              <dd className="text-sm font-semibold text-ink-900">{user.phone ? `+91 ${user.phone.replace(/^\+?91/, "").replace(/(\d{5})(\d{5})/, "$1 $2")}` : "Not added"}</dd>
            </div>
          </div>
        </dl>
      </Card>

      {user.role === "CUSTOMER" && otpLoginEnabled() && !user.phoneVerifiedAt && (
        <Card className="mt-4 p-5">
          <h2 className="text-sm font-bold text-ink-900">Log in with your mobile</h2>
          <p className="mb-3 mt-0.5 text-xs text-ink-500">Confirm your number once, and you can log in with a code instead of your password.</p>
          <PhoneForm mobile={user.phone?.replace(/\D/g, "").slice(-10)} />
        </Card>
      )}

      <div className="mt-4 grid grid-cols-2 gap-3">
        <Card className="p-5">
          <p className="text-sm text-ink-500">Confirmed bookings</p>
          <p className="mt-1 text-2xl font-extrabold text-ink-900 tabular">{stats._count}</p>
        </Card>
        <Card className="p-5">
          <p className="text-sm text-ink-500">Booked with us</p>
          <p className="mt-1 text-2xl font-extrabold text-ink-900 tabular">{money(stats._sum.total ?? 0)}</p>
        </Card>
      </div>

      {saved.length > 0 && (
        <Card className="mt-4 p-5">
          <h2 className="flex items-center gap-2 text-sm font-bold text-ink-900"><Users className="h-4 w-4 text-brand-600" aria-hidden /> Saved travellers</h2>
          <p className="mt-0.5 text-xs text-ink-500">Offered at checkout so you don&apos;t have to type them again.</p>
          <ul className="mt-3 divide-y divide-ink-100">
            {saved.map((t) => (
              <li key={t.id} className="flex items-center gap-3 py-2.5 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="font-semibold text-ink-900">{t.title} {t.firstName} {t.lastName}</span>
                  <span className="ml-2 text-xs text-ink-500">{t.type === "ADULT" ? "Adult" : t.type === "CHILD" ? "Child" : "Infant"}{t.passportNo ? " · passport saved" : ""}</span>
                </span>
                <form action={removeSavedTravellerAction}>
                  <input type="hidden" name="id" value={t.id} />
                  <button type="submit" className="inline-flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-rose-600 hover:bg-rose-50" aria-label={`Remove ${t.firstName} ${t.lastName}`}>
                    <Trash2 className="h-3.5 w-3.5" aria-hidden /> Remove
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card className="mt-4 divide-y divide-ink-100">
        <Row href="/trips" icon={<Luggage className="h-5 w-5" />} title="My trips" sub="Tickets, vouchers, cancellations and refunds" />
        {corporate && <Row href="/corporate" icon={<Briefcase className="h-5 w-5" />} title="Corporate portal" sub="Company bookings, approvals and billing" />}
        {user.role === "ADMIN" && <Row href={adminHref("/admin")} icon={<LayoutDashboard className="h-5 w-5" />} title="Admin panel" sub="Bookings, funnel, promo codes and margins" />}
        <Row href={`tel:${(settings["brand.supportPhone"] ?? "").replace(/\s/g, "")}`} icon={<Headset className="h-5 w-5" />} title="Call support · 9 AM–9 PM" sub={settings["brand.supportPhone"]} />
        <div className="flex items-center gap-4 p-5 text-sm text-ink-500">
          <ShieldCheck className="h-5 w-5 text-emerald-600" aria-hidden />
          Payments are processed securely by {gatewayName(paymentMode())}. MaxTravel never stores your card details.
        </div>
      </Card>

      <form action={logoutAction} className="mt-6">
        <input type="hidden" name="next" value="/" />
        <button type="submit" className="inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-rose-200 bg-white text-sm font-bold text-rose-600 hover:bg-rose-50 sm:w-auto sm:px-6">
          <LogOut className="h-4 w-4" aria-hidden /> Log out
        </button>
      </form>
    </div>
  );
}

function Row({ href, icon, title, sub }: { href: string; icon: React.ReactNode; title: string; sub?: string }) {
  return (
    <Link href={href} className="group flex items-center gap-4 p-5 hover:bg-ink-50">
      <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600">{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-sm font-bold text-ink-900">{title}</span>
        {sub && <span className="block truncate text-xs text-ink-500">{sub}</span>}
      </span>
      <ChevronRight className="h-4 w-4 text-ink-300 group-hover:text-brand-600" aria-hidden />
    </Link>
  );
}
