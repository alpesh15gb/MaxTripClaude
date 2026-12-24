import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { Building2, Pencil, Plus, Trash2 } from "lucide-react";
import type { MarkupRule } from "@prisma/client";
import { db } from "@/lib/db";
import { cn, money } from "@/lib/format";
import { getSettings } from "@/lib/pricing";
import { AIRLINE_BY_CODE, CITY_BY_CODE } from "@/lib/providers/mock/data";
import { CABINS, PRODUCTS, PRODUCT_LABEL } from "@/lib/admin/constants";
import { deleteRuleAction, toggleRuleAction } from "@/lib/admin/actions/markups";
import { ActionForm, ConfirmAction } from "@/components/admin/client";
import { FeesForm, PriceTester } from "@/components/admin/markup-forms";
import { PageHeader, Panel, ProductIcon } from "@/components/admin/ui";
import { Alert, Badge, LinkButton } from "@/components/ui";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Margins & markups" };

function conditions(r: MarkupRule & { company: { name: string } | null }) {
  const c: string[] = [];
  if (r.company) c.push(r.company.name);
  else if (r.channel !== "ALL") c.push(r.channel === "B2C" ? "B2C only" : "Corporate only");
  if (r.airline) c.push(AIRLINE_BY_CODE[r.airline]?.name ?? r.airline);
  if (r.origin || r.destination) c.push(`${r.origin ?? "Any"} → ${r.destination ?? "Any"}`);
  if (r.cabin) c.push(CABINS.find((x) => x.value === r.cabin)?.label ?? r.cabin);
  if (r.domestic != null) c.push(r.domestic ? "Domestic" : "International");
  if (r.city) c.push(CITY_BY_CODE[r.city]?.name ?? r.city);
  if (r.minStars != null) c.push(`${r.minStars}★+`);
  return c;
}

export default async function MarkupsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const [rules, companies, settings] = await Promise.all([
    db.markupRule.findMany({ include: { company: { select: { name: true } } }, orderBy: [{ priority: "desc" }, { createdAt: "asc" }] }),
    db.company.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getSettings(),
  ]);

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Margins & markups"
        sub="Markups are added on top of the supplier's net price before fees and GST."
        actions={
          <LinkButton href={adminHref("/admin/markups/new")} size="sm">
            <Plus className="h-4 w-4" /> New rule
          </LinkButton>
        }
      />
      {sp.saved && <Alert tone="success" className="mb-4">Rule saved. New searches use it straight away.</Alert>}

      <div className="mb-5 grid gap-3 md:grid-cols-3">
        {[
          { n: "1", t: "Most specific rule wins", d: "A company rule beats an airline or city rule, which beats a route, which beats a catch-all." },
          { n: "2", t: "Then priority", d: "If two rules are equally specific, the higher priority number wins." },
          { n: "3", t: "Floors & caps apply last", d: "Min / max per booking keep percent markups sensible on very cheap or very expensive fares." },
        ].map((x) => (
          <div key={x.n} className="flex gap-3 rounded-2xl border border-ink-100 bg-white p-4 shadow-soft">
            <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand-600 text-xs font-bold text-white">{x.n}</span>
            <span>
              <span className="block text-sm font-bold text-ink-900">{x.t}</span>
              <span className="block text-xs leading-relaxed text-ink-500">{x.d}</span>
            </span>
          </div>
        ))}
      </div>

      <Panel title="Test a price" sub="See which rule applies and exactly what the customer pays." className="mb-5">
        <PriceTester companies={companies} />
      </Panel>

      <div className="space-y-5">
        {PRODUCTS.map((p) => {
          const list = rules.filter((r) => r.product === p);
          return (
            <section key={p} className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
              <div className="flex items-center justify-between gap-3 border-b border-ink-100 px-5 py-3.5">
                <h2 className="flex items-center gap-3 text-[15px] font-bold text-ink-900">
                  <ProductIcon product={p} size="sm" /> {PRODUCT_LABEL[p]}
                  <span className="text-xs font-medium text-ink-400">{list.length} rule{list.length === 1 ? "" : "s"}</span>
                </h2>
                <Link href={adminHref(`/admin/markups/new?product=${p}`)} className="text-sm font-semibold text-brand-600 hover:text-brand-700">
                  + Add
                </Link>
              </div>
              {list.length === 0 ? (
                <p className="px-5 py-6 text-sm text-ink-400">No rules — {PRODUCT_LABEL[p].toLowerCase()} are sold at the supplier&apos;s net price.</p>
              ) : (
                <ul className="divide-y divide-ink-100">
                  {list.map((r) => {
                    const cond = conditions(r);
                    return (
                      <li key={r.id} className={cn("flex flex-col gap-3 px-5 py-3.5 sm:flex-row sm:items-center", !r.active && "opacity-60")}>
                        <div className="min-w-0 flex-1">
                          <Link href={adminHref(`/admin/markups/${r.id}`)} className="font-semibold text-ink-900 hover:text-brand-700">
                            {r.name}
                          </Link>
                          <div className="mt-1 flex flex-wrap gap-1.5">
                            {cond.length ? (
                              cond.map((c) => (
                                <span key={c} className="inline-flex items-center gap-1 rounded-md bg-ink-100 px-2 py-0.5 text-xs font-medium text-ink-600">
                                  {r.company?.name === c && <Building2 className="h-3 w-3" />}
                                  {c}
                                </span>
                              ))
                            ) : (
                              <span className="rounded-md bg-brand-50 px-2 py-0.5 text-xs font-medium text-brand-700">Catch-all</span>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-5 sm:gap-6">
                          <div className="w-28 text-right">
                            <p className="text-base font-extrabold text-ink-900 tabular">{r.markupType === "PERCENT" ? `${r.value}%` : money(r.value)}</p>
                            <p className="text-[11px] text-ink-500 tabular">
                              {r.minAmount != null || r.maxAmount != null ? `${r.minAmount != null ? money(r.minAmount) : "₹0"} – ${r.maxAmount != null ? money(r.maxAmount) : "no cap"}` : "no floor / cap"}
                            </p>
                          </div>
                          <Badge tone={r.priority ? "brand" : "neutral"} className="w-20 justify-center">
                            Priority {r.priority}
                          </Badge>
                          <ActionForm action={toggleRuleAction} fields={{ id: r.id, active: r.active ? "0" : "1" }}>
                            <button type="submit" role="switch" aria-checked={r.active} aria-label={`${r.active ? "Turn off" : "Turn on"} ${r.name}`} className={cn("relative h-6 w-11 rounded-full transition", r.active ? "bg-brand-600" : "bg-ink-200")}>
                              <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", r.active ? "left-[22px]" : "left-0.5")} />
                            </button>
                          </ActionForm>
                          <span className="ml-auto inline-flex items-center gap-1 sm:ml-0">
                            <Link href={adminHref(`/admin/markups/${r.id}`)} className="grid h-9 w-9 place-items-center rounded-lg text-ink-500 hover:bg-ink-100 hover:text-ink-900" aria-label={`Edit ${r.name}`}>
                              <Pencil className="h-4 w-4" />
                            </Link>
                            <ConfirmAction
                              action={deleteRuleAction}
                              fields={{ id: r.id }}
                              tone="danger"
                              variant="ghost"
                              size="icon"
                              className="h-9 w-9 text-ink-500 hover:bg-rose-50 hover:text-rose-600"
                              title={`Delete “${r.name}”?`}
                              body="Future prices will fall back to the next matching rule. Existing bookings are not affected."
                              confirmLabel="Delete rule"
                            >
                              <Trash2 className="h-4 w-4" />
                              <span className="sr-only">Delete</span>
                            </ConfirmAction>
                          </span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          );
        })}
      </div>

      <Panel title="Convenience fees & GST" sub="Charged per booking on top of the marked-up fare. GST applies to the fee and the markup." className="mt-5">
        <FeesForm values={settings} />
      </Panel>
    </div>
  );
}
