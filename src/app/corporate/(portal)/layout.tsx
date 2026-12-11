import type { Metadata } from "next";
import Link from "next/link";
import { Clock, ShieldAlert } from "lucide-react";
import { requireCorporate } from "@/lib/auth";
import { pendingApprovalCount } from "@/lib/corporate/data";
import { money } from "@/lib/format";
import { PortalShell } from "@/components/corporate/shell";
import { Logo } from "@/components/logo";
import { logoutAction } from "@/app/actions/auth";

export const metadata: Metadata = { title: { default: "MaxTravel for Business", template: "%s · MaxTravel Business" } };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireCorporate();
  const c = user.company;
  if (c.status !== "ACTIVE") {
    const pending = c.status === "PENDING";
    return (
      <div className="grid min-h-dvh place-items-center bg-ink-50 px-4">
        <div className="w-full max-w-md rounded-3xl border border-ink-100 bg-white p-8 text-center shadow-soft">
          <div className="flex justify-center">
            <Logo suffix="Business" href="/corporate" />
          </div>
          <div className={`mx-auto mt-8 grid h-14 w-14 place-items-center rounded-2xl ${pending ? "bg-amber-50 text-amber-600" : "bg-rose-50 text-rose-600"}`}>
            {pending ? <Clock className="h-7 w-7" /> : <ShieldAlert className="h-7 w-7" />}
          </div>
          <h1 className="mt-4 text-xl font-extrabold text-ink-900">{pending ? "Verification in progress" : "Account suspended"}</h1>
          <p className="mt-2 text-sm text-ink-500">
            {pending
              ? "Your company is being verified by MaxTravel. We'll email you once it's approved."
              : "Your company's MaxTravel Business account is suspended. Please contact business@maxtravel.in to restore access."}
          </p>
          <form action={logoutAction} className="mt-6">
            <input type="hidden" name="next" value="/corporate/login" />
            <button className="h-11 w-full rounded-xl border border-ink-200 text-sm font-semibold text-ink-800 hover:bg-ink-50">Log out</button>
          </form>
          <Link href="/" className="mt-3 inline-block text-sm font-semibold text-brand-700 hover:underline">
            Go to MaxTravel.in
          </Link>
        </div>
      </div>
    );
  }
  const pending = await pendingApprovalCount(user);
  const balance =
    c.billingMode === "WALLET"
      ? { label: "Wallet", value: money(c.walletBalance) }
      : c.billingMode === "CREDIT"
        ? { label: "Credit left", value: money(Math.max(0, c.creditLimit - c.creditUsed)) }
        : { label: "Billing", value: "Card" };
  return (
    <PortalShell
      role={user.role as "CORP_ADMIN" | "CORP_APPROVER" | "CORP_TRAVELLER"}
      companyName={c.name}
      balanceLabel={balance.label}
      balanceValue={balance.value}
      pending={pending}
      user={{ name: user.name, email: user.email }}
    >
      {children}
    </PortalShell>
  );
}
