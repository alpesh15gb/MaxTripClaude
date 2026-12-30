import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { CircleAlert, Pencil, Plus, Receipt, SlidersHorizontal, Trash2 } from "lucide-react";
import type { MarkupRule } from "@prisma/client";
import { db } from "@/lib/db";
import { addDays, cn, money } from "@/lib/format";
import { getSettings, inOrder, rulesClash, uncovered } from "@/lib/pricing";
import { AIRLINE_BY_CODE, CITY_BY_CODE } from "@/lib/providers/mock/data";
import { CABINS, PRODUCTS, PRODUCT_LABEL, PRODUCT_SINGULAR, marginOf, type AdminProduct } from "@/lib/admin/constants";
import { deleteRuleAction, toggleRuleAction } from "@/lib/admin/actions/markups";
import { ActionForm, ConfirmAction } from "@/components/admin/client";
import { FeesForm, PriceTester } from "@/components/admin/markup-forms";
import { Sections } from "@/components/admin/sections";
import { Empty, PageHeader, Panel, ProductIcon } from "@/components/admin/ui";
import { Alert, LinkButton } from "@/components/ui";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Margins & markups" };

type Rule = MarkupRule & { company: { name: string } | null };

const amount = (r: MarkupRule) => (r.markupType === "PERCENT" ? `${r.value}%` : money(r.value));

function limits(r: MarkupRule) {
  if (r.minAmount != null && r.maxAmount != null) return `${money(r.minAmount)} to ${money(r.maxAmount)}`;
  if (r.minAmount != null) return `at least ${money(r.minAmount)}`;
  if (r.maxAmount != null) return `at most ${money(r.maxAmount)}`;
  return r.markupType === "PERCENT" ? "no limits" : "per booking";
}

/** What a rule covers, a few words each. Empty for a rule that covers everything. */
function conditions(r: Rule) {
  const c: string[] = [];
  if (r.company) c.push(r.company.name);
  else if (r.channel !== "ALL") c.push(r.channel === "B2C" ? "Customers only" : "Companies only");
  if (r.airline) c.push(AIRLINE_BY_CODE[r.airline]?.name ?? r.airline);
  if (r.origin || r.destination) c.push(`${r.origin ?? "Anywhere"} → ${r.destination ?? "anywhere"}`);
  if (r.cabin) c.push(CABINS.find((x) => x.value === r.cabin)?.label ?? r.cabin);
  if (r.domestic != null) c.push(r.domestic ? "Domestic" : "International");
  if (r.city) c.push(CITY_BY_CODE[r.city]?.name ?? r.city);
  if (r.minStars != null) c.push(r.minStars >= 5 ? "5★" : `${r.minStars}★ and above`);
  return c;
}

/** "3% domestic, 4% international" or "8%": the markup when no narrower rule applies. */
function usual(rules: Rule[]) {
  const general = rules.filter((r) => r.active && !r.companyId && r.channel !== "CORPORATE" && !r.airline && !r.origin && !r.destination && !r.cabin && !r.city && r.minStars == null).sort(inOrder);
  const home = general.find((r) => r.domestic !== false);
  const abroad = general.find((r) => r.domestic !== true);
  if (!home && !abroad) return "None";
  if (home === abroad) return amount(home!);
  return [home && `${amount(home)} domestic`, abroad && `${amount(abroad)} international`].filter(Boolean).join(", ");
}

export default async function MarkupsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const product: AdminProduct = PRODUCTS.find((p) => p === sp.product) ?? "FLIGHT";
  const [rules, companies, settings, earned, used] = await Promise.all([
    db.markupRule.findMany({ include: { company: { select: { name: true } } }, orderBy: { createdAt: "asc" } }),
    db.company.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } }),
    getSettings(),
    db.booking.groupBy({ by: ["product"], where: { status: "CONFIRMED", createdAt: { gte: addDays(new Date(), -30) } }, _sum: { markup: true, convenienceFee: true, discount: true } }),
    db.booking.groupBy({ by: ["markupRuleId"], where: { status: "CONFIRMED", markupRuleId: { not: null } }, _count: { _all: true }, _sum: { markup: true } }),
  ]);
  const margin = (p: string) => {
    const s = earned.find((e) => e.product === p)?._sum;
    return marginOf({ markup: s?.markup ?? 0, convenienceFee: s?.convenienceFee ?? 0, discount: s?.discount ?? 0 });
  };
  const usage = new Map(used.map((u) => [u.markupRuleId, u]));

  const all = rules.filter((r) => r.product === product);
  const on = all.filter((r) => r.active).sort(inOrder);
  const off = all.filter((r) => !r.active);
  const gaps = uncovered(rules, product);
  const noun = PRODUCT_LABEL[product].toLowerCase();
  const gapText = [...new Set(gaps.map((g) => `${g.domestic == null ? "" : g.domestic ? "domestic " : "international "}${noun} for ${g.channel === "B2C" ? "customers" : "companies"}`))];
  const newHref = adminHref(`/admin/markups/new?product=${product}`);

  const row = (r: Rule, n?: number) => {
    const cond = conditions(r);
    const u = usage.get(r.id);
    const clash = rules.find((x) => rulesClash(r, x));
    return (
      <li key={r.id} className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 items-start gap-3">
          {n && <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink-100 text-xs font-bold text-ink-600 tabular">{n}</span>}
          <div className="min-w-0">
            <Link href={adminHref(`/admin/markups/${r.id}`)} className={cn("font-semibold hover:text-brand-700", r.active ? "text-ink-900" : "text-ink-500")}>
              {r.name}
            </Link>
            <p className="mt-0.5 text-sm text-ink-600">{cond.length ? cond.join(" · ") : `All ${n && n > 1 ? "other " : ""}${noun}`}</p>
            <p className="mt-0.5 text-xs text-ink-500">{u ? `${u._count._all} booking${u._count._all === 1 ? "" : "s"}, ${money(u._sum.markup ?? 0)} earned` : "Not used in a booking yet"}</p>
            {clash && (
              <p className="mt-1.5 flex items-start gap-1.5 text-xs font-medium text-amber-800">
                <CircleAlert className="mt-px h-3.5 w-3.5 shrink-0" /> Overlaps with “{clash.name}”. Give one of them a higher priority.
              </p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-4 pl-9 sm:pl-0">
          <div className="min-w-0 flex-1 sm:w-36 sm:flex-none sm:text-right">
            <p className={cn("text-lg font-extrabold leading-tight tabular", r.active ? "text-ink-900" : "text-ink-400")}>{amount(r)}</p>
            <p className="text-xs text-ink-500 tabular">{limits(r)}</p>
          </div>
          <ActionForm action={toggleRuleAction} fields={{ id: r.id, active: r.active ? "0" : "1" }}>
            <button type="submit" role="switch" aria-checked={r.active} aria-label={`${r.active ? "Turn off" : "Turn on"} ${r.name}`} className={cn("relative block h-6 w-11 rounded-full transition", r.active ? "bg-brand-600" : "bg-ink-200")}>
              <span className={cn("absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all", r.active ? "left-[22px]" : "left-0.5")} />
            </button>
          </ActionForm>
          <span className="inline-flex items-center">
            <Link href={adminHref(`/admin/markups/${r.id}`)} className="grid h-10 w-10 place-items-center rounded-lg text-ink-500 hover:bg-ink-100 hover:text-ink-900" aria-label={`Edit ${r.name}`}>
              <Pencil className="h-4 w-4" />
            </Link>
            <ConfirmAction
              action={deleteRuleAction}
              fields={{ id: r.id }}
              tone="danger"
              variant="ghost"
              size="icon"
              className="text-ink-500 hover:bg-rose-50 hover:text-rose-600"
              title={`Delete “${r.name}”?`}
              body="Future prices will fall back to the next matching rule. Existing bookings are not affected."
              confirmLabel="Delete rule"
            >
              <Trash2 className="h-4 w-4" />
              <span className="sr-only">Delete {r.name}</span>
            </ConfirmAction>
          </span>
        </div>
      </li>
    );
  };

  const markups = (
    <>
      <nav aria-label="Product" className="mb-5 grid grid-cols-2 gap-3 xl:grid-cols-4">
        {PRODUCTS.map((p) => (
          <Link
            key={p}
            href={adminHref(`/admin/markups?product=${p}`)}
            scroll={false}
            aria-current={p === product ? "page" : undefined}
            className={cn("rounded-2xl border bg-white p-4 shadow-soft transition", p === product ? "border-brand-500 ring-1 ring-brand-500" : "border-ink-100 hover:border-ink-300")}
          >
            <span className="flex items-center gap-2.5 text-sm font-bold text-ink-900">
              <ProductIcon product={p} size="sm" /> {PRODUCT_LABEL[p]}
            </span>
            <span className="mt-3 block text-sm font-semibold text-ink-800">{usual(rules.filter((r) => r.product === p))}</span>
            <span className="block text-xs text-ink-500">usual markup</span>
            <span className="mt-2 block text-xs text-ink-500">
              <span className="font-semibold text-ink-800 tabular">{money(margin(p))}</span> earned in 30 days
            </span>
          </Link>
        ))}
      </nav>

      <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-5">
          {gapText.length > 0 && (
            <Alert tone="warning" title={`Some ${noun} can be sold without a markup`}>
              No general rule covers {gapText.join(" or ")}. Unless a narrower rule applies, you earn only the booking fee on them.
            </Alert>
          )}
          <section className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
            <div className="flex items-start justify-between gap-3 border-b border-ink-100 px-5 py-4">
              <div>
                <h2 className="text-[15px] font-bold text-ink-900">{PRODUCT_SINGULAR[product]} rules</h2>
                <p className="mt-0.5 text-xs text-ink-500">Checked from the top. The first rule that fits a booking sets its markup, and only that one is used.</p>
              </div>
              <Link href={newHref} className="shrink-0 text-sm font-semibold text-brand-600 hover:text-brand-700">
                Add rule
              </Link>
            </div>
            {on.length ? (
              <ol className="divide-y divide-ink-100">{on.map((r, i) => row(r, i + 1))}</ol>
            ) : (
              <Empty title="No rules in use" body={`${PRODUCT_LABEL[product]} are sold at the supplier's price plus the booking fee.`} action={<LinkButton href={newHref} size="sm">Add the first rule</LinkButton>} />
            )}
          </section>
          {off.length > 0 && (
            <section className="overflow-hidden rounded-2xl border border-ink-100 bg-white shadow-soft">
              <h2 className="border-b border-ink-100 px-5 py-3.5 text-[15px] font-bold text-ink-900">Turned off</h2>
              <ul className="divide-y divide-ink-100">{off.map((r) => row(r))}</ul>
            </section>
          )}
        </div>
        <Panel title="Check a price" sub="What a customer would pay with today's rules and fees." className="xl:sticky xl:top-24">
          {/* The stamp makes it work the price out again after a rule or a fee has changed. */}
          <PriceTester key={product} product={product} companies={companies} stamp={JSON.stringify([all, settings])} />
        </Panel>
      </div>
    </>
  );

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Margins & markups"
        sub="What you add to the supplier's price, and what you charge per booking."
        actions={
          <LinkButton href={newHref} size="sm">
            <Plus className="h-4 w-4" /> New rule
          </LinkButton>
        }
      />
      {sp.saved && <Alert tone="success" className="mb-4">Rule saved. New searches use it straight away.</Alert>}
      <Sections
        label="Margins and fees"
        initial={sp.section}
        sections={[
          { id: "markups", label: "Markups", icon: <SlidersHorizontal className="h-4 w-4" />, content: markups },
          { id: "fees", label: "Booking fees & GST", icon: <Receipt className="h-4 w-4" />, content: <FeesForm values={settings} /> },
        ]}
      />
    </div>
  );
}
