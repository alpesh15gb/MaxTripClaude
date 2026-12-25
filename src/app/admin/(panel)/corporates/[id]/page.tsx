import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Ban, CheckCircle2, Mail, MapPin, Phone, ShieldCheck, Wallet } from "lucide-react";
import { db } from "@/lib/db";
import { cn, fmtDate, fmtDateTime, money } from "@/lib/format";
import { CABIN_LABEL, type Cabin } from "@/lib/providers/types";
import { setCompanyStatusAction } from "@/lib/admin/actions/corporates";
import { ConfirmAction } from "@/components/admin/client";
import { BillingForm, WalletTopUpForm } from "@/components/admin/corporate-forms";
import { Dl, Kpi, PageHeader, Panel, ProductIcon, Progress, StatusBadge } from "@/components/admin/ui";
import { Badge } from "@/components/ui";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Company" };

const ROLE = { CORP_ADMIN: "Travel admin", CORP_APPROVER: "Approver", CORP_TRAVELLER: "Traveller" } as Record<string, string>;
const TONE = { ACTIVE: "positive", PENDING: "attention", SUSPENDED: "negative" } as const;

export default async function CompanyDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const c = await db.company.findUnique({
    where: { id },
    include: {
      policy: true,
      users: { orderBy: [{ role: "asc" }, { name: "asc" }], select: { id: true, name: true, email: true, role: true, department: true, employeeCode: true, active: true } },
      walletTxns: { orderBy: { createdAt: "desc" }, take: 12 },
    },
  });
  if (!c) notFound();
  const [bookings, agg] = await Promise.all([
    db.booking.findMany({ where: { companyId: c.id, status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" }, take: 8, include: { traveller: { select: { name: true } } } }),
    db.booking.aggregate({ where: { companyId: c.id, status: "CONFIRMED" }, _sum: { total: true }, _count: true }),
  ]);
  const p = c.policy;
  const statusLabel = c.status === "PENDING" ? "Pending approval" : c.status.charAt(0) + c.status.slice(1).toLowerCase();

  return (
    <div className="animate-fade-up">
      <PageHeader
        back={{ href: adminHref("/admin/corporates"), label: "Corporates" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {c.name}
            <Badge tone={TONE[c.status as keyof typeof TONE] ?? "neutral"} dot>
              {statusLabel}
            </Badge>
          </span>
        }
        sub={[c.legalName, c.gstin ? `GSTIN ${c.gstin}` : null, `joined ${fmtDate(c.createdAt, { day: "numeric", month: "short", year: "numeric" })}`].filter(Boolean).join(" · ")}
        actions={
          <>
            {c.status !== "ACTIVE" && (
              <ConfirmAction
                action={setCompanyStatusAction}
                fields={{ id: c.id, status: "ACTIVE" }}
                variant="primary"
                title={`Approve ${c.name}?`}
                body={`Their ${c.users.length} user${c.users.length === 1 ? "" : "s"} will be able to sign in to the corporate portal and book. Check their GSTIN and billing setup first.`}
                confirmLabel="Approve company"
              >
                <CheckCircle2 className="h-4 w-4" /> {c.status === "SUSPENDED" ? "Reactivate" : "Approve"}
              </ConfirmAction>
            )}
            {c.status !== "SUSPENDED" && (
              <ConfirmAction
                action={setCompanyStatusAction}
                fields={{ id: c.id, status: "SUSPENDED" }}
                tone="danger"
                className="border-rose-200 text-rose-600 hover:border-rose-300 hover:bg-rose-50"
                title={`Suspend ${c.name}?`}
                body="Nobody at this company will be able to make new bookings. Existing bookings stay as they are."
                confirmLabel="Suspend"
              >
                <Ban className="h-4 w-4" /> Suspend
              </ConfirmAction>
            )}
          </>
        }
      />

      {c.status === "PENDING" && (
        <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <span className="font-semibold">Waiting for your approval.</span> This company signed up on the corporate portal; its team can&apos;t book until you approve it.
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Kpi label="Total spend" value={money(agg._sum.total ?? 0)} sub={`${agg._count} confirmed bookings`} />
        <Kpi label="Employees" value={c.users.length} sub={`${c.users.filter((u) => u.role === "CORP_APPROVER").length} approvers`} />
        {c.billingMode === "CREDIT" ? (
          <Kpi label="Credit available" value={money(Math.max(0, c.creditLimit - c.creditUsed))} sub={`${money(c.creditUsed)} used of ${money(c.creditLimit)}`} />
        ) : (
          <Kpi label="Wallet balance" value={money(c.walletBalance)} sub={c.billingMode === "WALLET" ? "Prepaid" : "Not used (card billing)"} />
        )}
        <Kpi label="Billing" value={c.billingMode === "WALLET" ? "Wallet" : c.billingMode === "CREDIT" ? "Credit line" : "Card"} />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Panel title="Recent bookings" bodyClass="px-0 pb-1" action={<Link href={adminHref(`/admin/bookings?company=${c.id}`)} className="text-sm font-semibold text-brand-600 hover:text-brand-700">View all</Link>}>
            {bookings.length === 0 ? (
              <p className="px-5 pb-4 text-sm text-ink-400">No bookings yet.</p>
            ) : (
              <ul className="divide-y divide-ink-100 border-t border-ink-100">
                {bookings.map((b) => (
                  <li key={b.id}>
                    <Link href={adminHref(`/admin/bookings/${b.id}`)} className="flex items-center gap-3 px-5 py-3 hover:bg-brand-50/40">
                      <ProductIcon product={b.product} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold text-ink-900">{b.title}</span>
                        <span className="block truncate text-xs text-ink-500">
                          <span className="font-mono">{b.ref}</span> · {b.traveller?.name ?? b.contactName} · {fmtDate(b.createdAt, { day: "numeric", month: "short" })}
                        </span>
                      </span>
                      <span className="hidden text-sm font-semibold tabular sm:block">{money(b.total)}</span>
                      <StatusBadge status={b.status} />
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>

          <Panel title="Employees" sub={`${c.users.length} people`} bodyClass="px-0 pb-1">
            <div className="relative overflow-x-auto border-t border-ink-100">
              <table className="w-full min-w-[560px] text-sm">
                <tbody className="divide-y divide-ink-100">
                  {c.users.map((u) => (
                    <tr key={u.id}>
                      <td className="px-5 py-2.5">
                        <span className="block font-semibold text-ink-900">{u.name}</span>
                        <span className="block text-xs text-ink-500">{u.email}</span>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={u.role === "CORP_ADMIN" ? "brand" : u.role === "CORP_APPROVER" ? "info" : "neutral"}>{ROLE[u.role] ?? u.role}</Badge>
                      </td>
                      <td className="px-3 py-2.5 text-ink-600">{u.department ?? "—"}</td>
                      <td className="px-5 py-2.5 text-right font-mono text-xs text-ink-500">{u.employeeCode ?? ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Panel>

          <Panel title="Wallet ledger" sub="Latest 12 entries" bodyClass="px-0 pb-1">
            {c.walletTxns.length === 0 ? (
              <p className="px-5 pb-4 text-sm text-ink-400">No wallet activity yet.</p>
            ) : (
              <div className="relative overflow-x-auto border-t border-ink-100">
                <table className="w-full min-w-[560px] text-sm">
                  <thead>
                    <tr className="bg-ink-50/70 text-left text-[11px] font-bold uppercase tracking-wider text-ink-500">
                      <th className="px-5 py-2.5">When</th>
                      <th className="px-3 py-2.5">Details</th>
                      <th className="px-3 py-2.5 text-right">Amount</th>
                      <th className="px-5 py-2.5 text-right">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-100">
                    {c.walletTxns.map((t) => (
                      <tr key={t.id}>
                        <td className="whitespace-nowrap px-5 py-2.5 text-xs text-ink-500">{fmtDateTime(t.createdAt)}</td>
                        <td className="px-3 py-2.5">
                          <Badge tone={t.type === "DEBIT" ? "neutral" : t.type === "REFUND" ? "info" : "positive"} className="mr-2">
                            {t.type.charAt(0) + t.type.slice(1).toLowerCase()}
                          </Badge>
                          <span className="text-ink-700">{t.note}</span>
                        </td>
                        <td className={cn("whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular", t.type === "DEBIT" ? "text-ink-900" : "text-emerald-700")}>
                          {t.type === "DEBIT" ? "−" : "+"}
                          {money(t.amount)}
                        </td>
                        <td className="whitespace-nowrap px-5 py-2.5 text-right text-ink-600 tabular">{money(t.balanceAfter)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>

        <div className="space-y-5">
          <Panel title="Add wallet funds" sub="Record a bank transfer you've received." action={<Wallet className="h-5 w-5 text-brand-500" />}>
            <WalletTopUpForm id={c.id} balance={c.walletBalance} />
          </Panel>
          <Panel title="Billing">
            {c.billingMode === "CREDIT" && (
              <div className="mb-4">
                <Progress value={c.creditUsed} max={c.creditLimit} className="h-2" />
                <p className="mt-1.5 text-xs text-ink-500 tabular">
                  {money(c.creditUsed)} used of {money(c.creditLimit)}
                </p>
              </div>
            )}
            <BillingForm id={c.id} billingMode={c.billingMode} creditLimit={c.creditLimit} creditUsed={c.creditUsed} />
          </Panel>
          <Panel title="Travel policy" sub="Set by the company's travel admin" action={<ShieldCheck className="h-5 w-5 text-ink-300" />}>
            {p ? (
              <Dl
                cols={1}
                items={[
                  ["Highest cabin", CABIN_LABEL[p.maxCabin as Cabin] ?? p.maxCabin],
                  ["Max flight fare", money(p.maxFlightFare)],
                  ["Hotels", `Up to ${money(p.maxHotelPerNight)}/night · ${p.maxHotelStars}★ max`],
                  ["Book ahead", `${p.minAdvanceDays} days`],
                  ["Approval", p.approvalMode === "ALWAYS" ? "Every booking" : p.approvalMode === "NEVER" ? "Never" : "Only out-of-policy trips"],
                  ["Cabs allowed", p.allowedCabTypes.split(",").map((x) => (x === "SUV" ? "SUV" : x.charAt(0) + x.slice(1).toLowerCase())).join(", ")],
                  ["Insurance", p.insuranceMandatory ? "Mandatory" : "Optional"],
                ]}
              />
            ) : (
              <p className="text-sm text-ink-400">No policy set yet.</p>
            )}
          </Panel>
          <Panel title="Contact">
            <div className="space-y-2.5 text-sm text-ink-700">
              <p className="flex items-center gap-2.5">
                <Mail className="h-4 w-4 text-ink-400" /> <a href={`mailto:${c.contactEmail}`} className="hover:underline">{c.contactEmail}</a>
              </p>
              {c.contactPhone && (
                <p className="flex items-center gap-2.5">
                  <Phone className="h-4 w-4 text-ink-400" /> <a href={`tel:${c.contactPhone}`} className="hover:underline">{c.contactPhone}</a>
                </p>
              )}
              {(c.address || c.city) && (
                <p className="flex items-start gap-2.5">
                  <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" /> {[c.address, c.city, c.state].filter(Boolean).join(", ")}
                </p>
              )}
              {c.pan && <p className="text-xs text-ink-500">PAN on file</p>}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
