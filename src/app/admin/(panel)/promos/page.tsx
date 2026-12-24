import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { BadgePercent, Pencil, Plus, Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { cn, fmtDate, money } from "@/lib/format";
import { PRODUCTS, PRODUCT_LABEL } from "@/lib/admin/constants";
import { deletePromoAction, togglePromoAction } from "@/lib/admin/actions/promos";
import { ActionForm, ConfirmAction } from "@/components/admin/client";
import { Empty, PageHeader, Progress, ProductIcon, Table, Td, Th, Tr } from "@/components/admin/ui";
import { Alert, Badge, LinkButton } from "@/components/ui";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Promo codes" };

function state(p: { active: boolean; validFrom: Date; validTo: Date | null; usageLimit: number | null; usedCount: number }) {
  const now = new Date();
  if (!p.active) return { label: "Paused", tone: "neutral" as const };
  if (p.validTo && p.validTo < now) return { label: "Expired", tone: "negative" as const };
  if (p.validFrom > now) return { label: "Scheduled", tone: "info" as const };
  if (p.usageLimit != null && p.usedCount >= p.usageLimit) return { label: "Used up", tone: "attention" as const };
  return { label: "Live", tone: "positive" as const };
}

export default async function PromosPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const promos = await db.promoCode.findMany({ orderBy: [{ active: "desc" }, { createdAt: "desc" }] });
  const live = promos.filter((p) => state(p).label === "Live").length;

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Promo codes"
        sub={`${promos.length} codes · ${live} live right now`}
        actions={
          <LinkButton href={adminHref("/admin/promos/new")} size="sm">
            <Plus className="h-4 w-4" /> New promo code
          </LinkButton>
        }
      />
      {sp.saved && (
        <Alert tone="success" className="mb-4">
          Saved <span className="font-mono font-semibold">{sp.saved}</span>.
        </Alert>
      )}
      {promos.length === 0 ? (
        <div className="rounded-2xl border border-ink-100 bg-white shadow-soft">
          <Empty icon={<BadgePercent className="h-6 w-6" />} title="No promo codes yet" body="Create a code to offer discounts at checkout." action={<LinkButton href={adminHref("/admin/promos/new")} size="sm">New promo code</LinkButton>} />
        </div>
      ) : (
        <Table minWidth={1100}>
          <thead>
            <tr>
              <Th>Code</Th>
              <Th>Discount</Th>
              <Th right>Min order</Th>
              <Th>Products</Th>
              <Th>Channel</Th>
              <Th>Validity</Th>
              <Th>Redemptions</Th>
              <Th>Active</Th>
              <Th right>
                <span className="sr-only">Actions</span>
              </Th>
            </tr>
          </thead>
          <tbody>
            {promos.map((p) => {
              const st = state(p);
              const prods = p.products.split(",").filter(Boolean);
              return (
                <Tr key={p.id}>
                  <Td className="max-w-64">
                    <Link href={adminHref(`/admin/promos/${p.id}`)} className="font-mono text-[13px] font-bold tracking-wider text-brand-700 hover:underline">
                      {p.code}
                    </Link>
                    <span className="block truncate text-xs text-ink-500">{p.title}</span>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <span className="font-semibold text-ink-900">{p.discountType === "PERCENT" ? `${p.value}%` : money(p.value)}</span>
                    {p.maxDiscount != null && <span className="block text-xs text-ink-500">up to {money(p.maxDiscount)}</span>}
                    {p.firstBookingOnly && <span className="block text-xs text-accent-600">First booking</span>}
                  </Td>
                  <Td right className="text-ink-700">
                    {p.minOrder ? money(p.minOrder) : "—"}
                  </Td>
                  <Td>
                    <span className="flex gap-1">
                      {prods.length === PRODUCTS.length ? (
                        <Badge tone="brand">All products</Badge>
                      ) : (
                        prods.map((x) => (
                          <span key={x} title={PRODUCT_LABEL[x]}>
                            <ProductIcon product={x} size="sm" />
                          </span>
                        ))
                      )}
                    </span>
                  </Td>
                  <Td className="text-ink-600">{p.channel === "ALL" ? "All" : p.channel === "B2C" ? "B2C" : "Corporate"}</Td>
                  <Td className="whitespace-nowrap text-xs text-ink-600">
                    <Badge tone={st.tone} dot className="mb-1">
                      {st.label}
                    </Badge>
                    <span className="block">
                      {fmtDate(p.validFrom, { day: "numeric", month: "short" })} – {p.validTo ? fmtDate(p.validTo, { day: "numeric", month: "short", year: "2-digit" }) : "no end"}
                    </span>
                  </Td>
                  <Td className="w-44">
                    <span className="mb-1.5 block text-xs font-medium text-ink-700 tabular">
                      {p.usedCount.toLocaleString("en-IN")}
                      {p.usageLimit != null ? ` / ${p.usageLimit.toLocaleString("en-IN")}` : " used"}
                      {!p.showOnSite && <span className="ml-1.5 text-ink-400">· hidden</span>}
                    </span>
                    {p.usageLimit != null ? <Progress value={p.usedCount} max={p.usageLimit} /> : <span className="block h-1.5 rounded-full bg-ink-100" />}
                  </Td>
                  <Td>
                    <ActionForm action={togglePromoAction} fields={{ id: p.id, active: p.active ? "0" : "1" }}>
                      <button type="submit" role="switch" aria-checked={p.active} aria-label={`${p.active ? "Pause" : "Activate"} ${p.code}`} className={cn("relative h-6 w-11 rounded-full transition", p.active ? "bg-brand-600" : "bg-ink-200")}>
                        <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", p.active ? "left-[22px]" : "left-0.5")} />
                      </button>
                    </ActionForm>
                  </Td>
                  <Td right>
                    <span className="inline-flex items-center gap-1">
                      <Link href={adminHref(`/admin/promos/${p.id}`)} className="grid h-9 w-9 place-items-center rounded-lg text-ink-500 hover:bg-ink-100 hover:text-ink-900" aria-label={`Edit ${p.code}`}>
                        <Pencil className="h-4 w-4" />
                      </Link>
                      <ConfirmAction
                        action={deletePromoAction}
                        fields={{ id: p.id }}
                        tone="danger"
                        variant="ghost"
                        size="icon"
                        className="h-9 w-9 text-ink-500 hover:bg-rose-50 hover:text-rose-600"
                        title={`Delete ${p.code}?`}
                        body={`Customers won't be able to use ${p.code} any more. Past bookings keep their discount. To stop it temporarily, pause it instead.`}
                        confirmLabel="Delete code"
                      >
                        <Trash2 className="h-4 w-4" />
                        <span className="sr-only">Delete {p.code}</span>
                      </ConfirmAction>
                    </span>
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
