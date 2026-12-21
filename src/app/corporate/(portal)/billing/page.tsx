import type { Metadata } from "next";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Building2, CreditCard, Info, Landmark, Receipt, RotateCcw, Wallet } from "lucide-react";
import { requireCorporate } from "@/lib/auth";
import { customerPrice } from "@/lib/booking/customer-price";
import { db } from "@/lib/db";
import { addMonths, monthKey, monthLabel, startOfMonth } from "@/lib/corporate/data";
import { cn, fmtDate, fmtDateTime, money } from "@/lib/format";
import { Badge, Card, CardHeader, EmptyState } from "@/components/ui";
import { PageHeader, Table, Td } from "@/components/corporate/ui";

export const metadata: Metadata = { title: "Billing" };

const MODE_LABEL: Record<string, string> = { WALLET: "Prepaid wallet", CREDIT: "Credit line", CARD: "Card at checkout" };

export default async function BillingPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const admin = await requireCorporate(["CORP_ADMIN"]);
  const c = admin.company;
  const since = addMonths(startOfMonth(), -11);

  const [txns, bookings] = await Promise.all([
    db.walletTxn.findMany({ where: { companyId: c.id }, orderBy: { createdAt: "desc" }, take: 50 }),
    db.booking.findMany({
      where: { companyId: c.id, status: { in: ["CONFIRMED", "CANCELLED"] }, createdAt: { gte: since } },
      select: { id: true, ref: true, title: true, status: true, total: true, markup: true, addonsTotal: true, insuranceTotal: true, discount: true, gstOnFee: true, convenienceFee: true, invoiceNo: true, createdAt: true, contactName: true, traveller: { select: { name: true } } },
      orderBy: { createdAt: "desc" },
    }),
  ]);

  const months = Array.from({ length: 12 }, (_, i) => addMonths(startOfMonth(), -i))
    .map((d) => {
      const rows = bookings.filter((b) => monthKey(b.createdAt) === monthKey(d));
      const confirmed = rows.filter((b) => b.status === "CONFIRMED");
      return {
        key: monthKey(d),
        label: monthLabel(d, true),
        count: confirmed.length,
        total: confirmed.reduce((a, b) => a + b.total, 0),
        fees: confirmed.map(customerPrice).reduce((a, p) => a + p.convenienceFee + p.gstOnFee, 0),
        invoices: rows.filter((b) => b.invoiceNo).length,
      };
    })
    .filter((m, i) => i === 0 || m.count || m.invoices);
  const selected = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : null;
  const invoices = selected ? bookings.filter((b) => monthKey(b.createdAt) === selected && b.invoiceNo) : [];
  const avail = Math.max(0, c.creditLimit - c.creditUsed);
  const usedPct = c.creditLimit ? Math.min(100, (c.creditUsed / c.creditLimit) * 100) : 0;
  const monthSpend = months[0]?.total ?? 0;

  return (
    <div className="animate-fade-up">
      <PageHeader title="Billing" sub="How your company pays for travel, every transaction, and monthly statements with GST invoices." />

      <div className="grid gap-6 lg:grid-cols-5">
        <div className="min-w-0 space-y-6 lg:col-span-3">
        <Card className="overflow-hidden">
          <div className="hero-mesh relative p-6 text-white sm:p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-white/70">{c.billingMode === "CREDIT" ? "Credit available" : c.billingMode === "WALLET" ? "Wallet balance" : "Billing"}</p>
                <p className="mt-1 text-4xl font-extrabold tracking-tight tabular">{c.billingMode === "CREDIT" ? money(avail) : c.billingMode === "WALLET" ? money(c.walletBalance) : "Card"}</p>
              </div>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                {c.billingMode === "CARD" ? <CreditCard className="h-3.5 w-3.5" /> : <Wallet className="h-3.5 w-3.5" />}
                {MODE_LABEL[c.billingMode] ?? c.billingMode}
              </span>
            </div>
            {c.billingMode === "CREDIT" && (
              <div className="mt-6">
                <div className="h-2.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-valuenow={Math.round(usedPct)} aria-valuemin={0} aria-valuemax={100} aria-label="Credit used">
                  <div className={cn("h-full rounded-full", usedPct > 85 ? "bg-rose-400" : usedPct > 60 ? "bg-amber-300" : "bg-emerald-300")} style={{ width: `${usedPct}%` }} />
                </div>
                <div className="mt-2 flex justify-between text-xs text-white/70">
                  <span>
                    {money(c.creditUsed)} used ({Math.round(usedPct)}%)
                  </span>
                  <span>Limit {money(c.creditLimit)}</span>
                </div>
              </div>
            )}
          </div>
          <dl className="grid grid-cols-2 divide-x divide-ink-100 sm:grid-cols-3">
            <div className="px-5 py-4">
              <dt className="text-xs text-ink-500">Spend this month</dt>
              <dd className="mt-0.5 font-bold text-ink-900 tabular">{money(monthSpend)}</dd>
            </div>
            <div className="px-5 py-4">
              <dt className="text-xs text-ink-500">Bookings this month</dt>
              <dd className="mt-0.5 font-bold text-ink-900 tabular">{months[0]?.count ?? 0}</dd>
            </div>
            <div className="col-span-2 border-t border-ink-100 px-5 py-4 sm:col-span-1 sm:border-t-0">
              <dt className="text-xs text-ink-500">Billed to</dt>
              <dd className="mt-0.5 truncate font-bold text-ink-900" title={c.legalName ?? c.name}>
                {c.legalName ?? c.name}
              </dd>
              {c.gstin && <dd className="font-mono text-xs text-ink-500">GSTIN {c.gstin}</dd>}
            </div>
          </dl>
          {c.billingMode === "WALLET" && c.walletBalance < 50000 && (
            <p className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-5 py-3 text-sm text-amber-900">
              <Info className="h-4 w-4 shrink-0" /> Your balance is running low. Bookings and approvals fail when the wallet can&apos;t cover the fare.
            </p>
          )}
        </Card>

        <Card className="overflow-hidden">
          <CardHeader title="Transactions" subtitle={c.billingMode === "WALLET" ? "Top-ups, booking charges and refunds on your wallet" : "Wallet activity"} />
          {txns.length ? (
            <ul className="divide-y divide-ink-100">
              {txns.map((t) => {
                const credit = t.type !== "DEBIT";
                const Icon = t.type === "REFUND" ? RotateCcw : credit ? ArrowDownLeft : ArrowUpRight;
                return (
                  <li key={t.id} className="flex items-center gap-3.5 px-5 py-3.5">
                    <span className={cn("grid h-9 w-9 shrink-0 place-items-center rounded-xl", credit ? "bg-emerald-50 text-emerald-600" : "bg-ink-100 text-ink-600")}>
                      <Icon className="h-4 w-4" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-ink-900">
                        {t.bookingId ? (
                          <Link href={`/booking/${t.bookingId}`} className="hover:text-brand-700">
                            {t.note ?? "Booking"}
                          </Link>
                        ) : (
                          (t.note ?? (t.type === "CREDIT" ? "Top-up" : "Adjustment"))
                        )}
                      </p>
                      <p className="text-xs text-ink-500">
                        {t.type === "CREDIT" ? "Top-up" : t.type === "REFUND" ? "Refund" : "Booking charge"} · {fmtDateTime(t.createdAt)}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className={cn("text-sm font-bold tabular", credit ? "text-emerald-700" : "text-ink-900")}>
                        {credit ? "+" : "−"}
                        {money(t.amount)}
                      </p>
                      <p className="text-[11px] text-ink-400 tabular">Bal. {money(t.balanceAfter)}</p>
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className="p-5">
              <EmptyState icon={<Wallet className="h-6 w-6" />} title="No transactions yet" body="Top-ups and booking charges will be listed here." />
            </div>
          )}
        </Card>

        </div>
        <div className="min-w-0 space-y-6 lg:col-span-2">
        <Card>
          <CardHeader title={c.billingMode === "CREDIT" ? "Pay your credit line" : "Add funds"} subtitle="Top up by bank transfer (NEFT / RTGS / IMPS)" />
          <div className="space-y-4 p-5">
            <div className="rounded-xl border border-dashed border-ink-200 bg-ink-50/60 p-4">
              <div className="mb-2 flex items-center justify-between">
                <p className="flex items-center gap-2 text-sm font-bold text-ink-900">
                  <Landmark className="h-4 w-4 text-ink-500" /> MaxTravel bank account
                </p>
                <Badge tone="attention">Sample details</Badge>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-sm">
                <dt className="text-ink-500">Account name</dt>
                <dd className="font-semibold text-ink-900">MaxTravel (sample)</dd>
                <dt className="text-ink-500">Account no.</dt>
                <dd className="font-mono font-semibold text-ink-900">0000 0000 0000</dd>
                <dt className="text-ink-500">IFSC</dt>
                <dd className="font-mono font-semibold text-ink-900">SAMP0000000</dd>
                <dt className="text-ink-500">Reference</dt>
                <dd className="font-mono font-semibold text-ink-900">{c.gstin ?? c.name}</dd>
              </dl>
              <p className="mt-3 text-xs text-ink-500">Placeholder details for this build — MaxTravel will share the real account with you during onboarding.</p>
            </div>
            <ol className="space-y-2 text-sm text-ink-600">
              <li className="flex gap-2.5">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-700">1</span>
                Transfer any amount, quoting your GSTIN as the reference.
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-700">2</span>
                Email the UTR number to cs@maxtravel.in.
              </li>
              <li className="flex gap-2.5">
                <span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand-100 text-[11px] font-bold text-brand-700">3</span>
                MaxTravel credits your {c.billingMode === "CREDIT" ? "credit line" : "wallet"}, usually within 2 working hours. It shows in the ledger below.
              </li>
            </ol>
            {c.billingMode !== "CREDIT" && (
              <div className="flex gap-2.5 rounded-xl bg-brand-50/70 p-3.5 text-sm text-brand-900">
                <Building2 className="mt-0.5 h-4 w-4 shrink-0" />
                <p>
                  <span className="font-semibold">Prefer to pay monthly?</span> Ask your MaxTravel account manager at cs@maxtravel.in to review a credit line for {c.name}.
                </p>
              </div>
            )}
          </div>
        </Card>
          <Card className="overflow-hidden">
            <CardHeader title="Monthly statements" subtitle="Confirmed bookings by month booked" />
            <ul className="divide-y divide-ink-100">
              {months.map((m) => (
                <li key={m.key}>
                  <Link
                    href={`/corporate/billing?month=${m.key}#invoices`}
                    scroll={false}
                    className={cn("flex items-center gap-3 px-5 py-3.5 transition hover:bg-ink-50/70", selected === m.key && "bg-brand-50/60")}
                    aria-current={selected === m.key ? "true" : undefined}
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-ink-900">{m.label}</p>
                      <p className="text-xs text-ink-500">
                        {m.count} booking{m.count === 1 ? "" : "s"} · {m.invoices} GST invoice{m.invoices === 1 ? "" : "s"}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-sm font-bold text-ink-900 tabular">{money(m.total)}</p>
                      <p className="text-[11px] text-ink-400 tabular">fees + GST {money(m.fees)}</p>
                    </div>
                  </Link>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      {selected && (
        <Card id="invoices" className="mt-6 scroll-mt-24 overflow-hidden">
          <CardHeader
            title={`GST invoices · ${monthLabel(new Date(Number(selected.slice(0, 4)), Number(selected.slice(5)) - 1, 1), true)}`}
            subtitle={`${invoices.length} invoice${invoices.length === 1 ? "" : "s"} issued to ${c.legalName ?? c.name}`}
            action={
              <Link href="/corporate/billing" scroll={false} className="shrink-0 text-sm font-semibold text-ink-500 hover:text-ink-800">
                Close
              </Link>
            }
          />
          {invoices.length ? (
            <Table head={["Invoice no.", "Booking", "Traveller", "Booked on", "Amount", ""]}>
              {invoices.map((b) => (
                <tr key={b.id} className="hover:bg-ink-50/60">
                  <Td className="font-mono text-xs font-semibold text-ink-800">{b.invoiceNo}</Td>
                  <Td>
                    <p className="font-semibold text-ink-900">{b.title}</p>
                    <p className="text-xs text-ink-500">
                      {b.ref}
                      {b.status === "CANCELLED" ? " · cancelled" : ""}
                    </p>
                  </Td>
                  <Td className="text-ink-700">{b.traveller?.name ?? b.contactName ?? "—"}</Td>
                  <Td className="whitespace-nowrap text-ink-600">{fmtDate(b.createdAt, { day: "numeric", month: "short", year: "numeric" })}</Td>
                  <Td className="font-bold tabular">{money(b.total)}</Td>
                  <Td className="text-right">
                    <Link href={`/booking/${b.id}/invoice`} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50">
                      <Receipt className="h-4 w-4" /> View invoice
                    </Link>
                  </Td>
                </tr>
              ))}
            </Table>
          ) : (
            <p className="px-5 py-8 text-center text-sm text-ink-500">No invoices were issued this month.</p>
          )}
        </Card>
      )}
    </div>
  );
}
