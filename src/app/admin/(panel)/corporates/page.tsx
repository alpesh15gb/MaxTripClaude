import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { db } from "@/lib/db";
import { cn, fmtDate, money } from "@/lib/format";
import { sp1, type SP } from "@/lib/admin/queries";
import { FilterForm, PillSelect } from "@/components/admin/client";
import { Empty, PageHeader, Progress, Table, Td, Th, Tr } from "@/components/admin/ui";
import { Badge } from "@/components/ui";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Corporates" };

const COMPANY_TONE = { ACTIVE: "positive", PENDING: "attention", SUSPENDED: "negative" } as const;
const BILLING = { WALLET: "Prepaid wallet", CREDIT: "Credit line", CARD: "Card" } as Record<string, string>;

export default async function CorporatesPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const status = sp1(sp, "status");
  const companies = await db.company.findMany({
    where: status ? { status } : {},
    orderBy: [{ createdAt: "desc" }],
    include: { _count: { select: { users: true } } },
  });
  const spend = await db.booking.groupBy({ by: ["companyId"], where: { companyId: { in: companies.map((c) => c.id) }, status: "CONFIRMED" }, _sum: { total: true }, _count: true });
  const byId = new Map(spend.map((s) => [s.companyId, s]));
  const pending = companies.filter((c) => c.status === "PENDING").length;
  // Pending approvals first.
  companies.sort((a, b) => Number(b.status === "PENDING") - Number(a.status === "PENDING"));

  return (
    <div className="animate-fade-up">
      <PageHeader title="Corporates" sub={`${companies.length} companies${pending ? ` · ${pending} waiting for approval` : ""}`} />
      <div className="mb-4 rounded-2xl border border-ink-100 bg-white p-3 shadow-soft">
        <FilterForm action={adminHref("/admin/corporates")}>
          <PillSelect name="status" defaultValue={status ?? ""} active={!!status} aria-label="Status">
            <option value="">All statuses</option>
            <option value="PENDING">Pending approval</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">Suspended</option>
          </PillSelect>
        </FilterForm>
      </div>
      {companies.length === 0 ? (
        <div className="rounded-2xl border border-ink-100 bg-white shadow-soft">
          <Empty icon={<Building2 className="h-6 w-6" />} title="No companies here" body="Companies appear when they sign up on the corporate portal." />
        </div>
      ) : (
        <Table minWidth={980}>
          <thead>
            <tr>
              <Th>Company</Th>
              <Th>Status</Th>
              <Th>Billing</Th>
              <Th>Balance / credit</Th>
              <Th right>Employees</Th>
              <Th right>Bookings</Th>
              <Th right>Spend</Th>
            </tr>
          </thead>
          <tbody>
            {companies.map((c) => {
              const s = byId.get(c.id);
              return (
                <Tr key={c.id} className={cn(c.status === "PENDING" && "bg-amber-50/40")}>
                  <Td>
                    <Link href={adminHref(`/admin/corporates/${c.id}`)} className="flex items-center gap-3">
                      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-sm font-bold text-white">{c.name.slice(0, 1)}</span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink-900 hover:text-brand-700">{c.name}</span>
                        <span className="block truncate text-xs text-ink-500">
                          {[c.city, c.gstin].filter(Boolean).join(" · ") || c.contactEmail} · joined {fmtDate(c.createdAt, { day: "numeric", month: "short", year: "numeric" })}
                        </span>
                      </span>
                    </Link>
                  </Td>
                  <Td>
                    <Badge tone={COMPANY_TONE[c.status as keyof typeof COMPANY_TONE] ?? "neutral"} dot>
                      {c.status === "PENDING" ? "Pending approval" : c.status.charAt(0) + c.status.slice(1).toLowerCase()}
                    </Badge>
                  </Td>
                  <Td className="text-ink-700">{BILLING[c.billingMode] ?? c.billingMode}</Td>
                  <Td className="w-56">
                    {c.billingMode === "CREDIT" ? (
                      <>
                        <span className="mb-1.5 block text-xs text-ink-600 tabular">
                          <span className="font-semibold text-ink-900">{money(c.creditUsed)}</span> of {money(c.creditLimit)}
                        </span>
                        <Progress value={c.creditUsed} max={c.creditLimit} />
                      </>
                    ) : c.billingMode === "WALLET" ? (
                      <span className={cn("font-semibold tabular", c.walletBalance < 25000 ? "text-amber-700" : "text-ink-900")}>{money(c.walletBalance)}</span>
                    ) : (
                      <span className="text-ink-400">—</span>
                    )}
                  </Td>
                  <Td right>{c._count.users}</Td>
                  <Td right>{s?._count ?? 0}</Td>
                  <Td right className="font-semibold text-ink-900">
                    {money(s?._sum.total ?? 0)}
                  </Td>
                </Tr>
              );
            })}
          </tbody>
        </Table>
      )}
    </div>
  );
}
