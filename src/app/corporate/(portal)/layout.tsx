import type { Metadata } from "next";
import { requireCorporate } from "@/lib/auth";
import { pendingApprovalCount } from "@/lib/corporate/data";
import { money } from "@/lib/format";
import { PortalShell } from "@/components/corporate/shell";

export const metadata: Metadata = { title: { default: "MaxTravel for Business", template: "%s · MaxTravel Business" }, robots: { index: false, follow: false } };

export default async function PortalLayout({ children }: { children: React.ReactNode }) {
  const user = await requireCorporate(); // also sends pending and suspended companies to their notice page
  const c = user.company;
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
