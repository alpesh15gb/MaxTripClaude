import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Clock, ShieldAlert } from "lucide-react";
import { logoutAction } from "@/app/actions/auth";
import { Logo } from "@/components/logo";
import { currentUser, CORP_ROLES, type Role } from "@/lib/auth";

export const metadata: Metadata = { title: { absolute: "Account status · MaxTravel Business" }, robots: { index: false } };

/** Where requireCorporate() sends members of a company that isn't active. Shows nothing about the company. */
export default async function AccountStatusPage() {
  const u = await currentUser();
  if (!u || !CORP_ROLES.includes(u.role as Role) || !u.company) redirect("/corporate/login");
  if (u.company.status === "ACTIVE") redirect("/corporate");
  const pending = u.company.status === "PENDING";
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
            : "Your company's MaxTravel Business account is suspended. Please contact cs@maxtravel.in to restore access."}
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
