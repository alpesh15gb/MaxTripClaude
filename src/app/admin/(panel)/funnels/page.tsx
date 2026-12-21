import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { Laptop, ShoppingCart, Smartphone, TrendingDown, UserRound, X, Zap } from "lucide-react";
import { db } from "@/lib/db";
import { addDays, money, timeAgo } from "@/lib/format";
import { getSettings } from "@/lib/pricing";
import { funnelWhere, pageOf, rangeDays, sp1, startOfDay, PAGE_SIZE, type SP } from "@/lib/admin/queries";
import { recoveryMessage } from "@/lib/admin/recovery";
import { pct, PRODUCTS, PRODUCT_LABEL, STAGES, STAGE_LABEL, stageRank } from "@/lib/admin/constants";
import { FunnelChart } from "@/components/admin/charts";
import { CopyButton, FilterForm, PillSelect } from "@/components/admin/client";
import { Empty, Kpi, PageHeader, Pagination, Panel, ProductIcon, StageDots, Table, Td, Th, Tr } from "@/components/admin/ui";

export const metadata = { title: "Abandoned carts & funnels" };

export default async function FunnelsPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const days = rangeDays(sp, [1, 7, 30, 90], 30);
  const product = sp1(sp, "product");
  const stage = sp1(sp, "stage");
  const contact = sp1(sp, "contact");
  const page = pageOf(sp);
  const today = startOfDay();
  const weekAgo = startOfDay(addDays(new Date(), -6));
  const abandonedWhere = funnelWhere(sp, { completed: false });

  const [all, rows, total, todayCount, weekAgg, settings] = await Promise.all([
    db.funnelSession.findMany({ where: funnelWhere({ range: String(days), product }), select: { stage: true, completed: true } }),
    db.funnelSession.findMany({ where: abandonedWhere, orderBy: { updatedAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.funnelSession.count({ where: abandonedWhere }),
    db.funnelSession.count({ where: { completed: false, updatedAt: { gte: today }, stage: { in: ["SELECT", "TRAVELLERS", "PAYMENT"] }, ...(product ? { product } : {}) } }),
    db.funnelSession.aggregate({ where: { completed: false, updatedAt: { gte: weekAgo }, stage: { in: ["SELECT", "TRAVELLERS", "PAYMENT"] }, ...(product ? { product } : {}) }, _sum: { itemPrice: true }, _count: true }),
    getSettings(),
  ]);

  const funnel = STAGES.map((s) => ({ stage: s, count: all.filter((x) => (s === "COMPLETED" ? x.completed : x.completed || stageRank(x.stage) >= stageRank(s))).length }));
  // Biggest leak = stage with the largest share of shoppers who stopped there.
  const stops = STAGES.slice(0, -1).map((s) => ({ stage: s, n: all.filter((x) => !x.completed && x.stage === s).length }));
  const topDrop = stops.sort((a, b) => b.n - a.n)[0];
  const abandonedTotal = all.filter((x) => !x.completed).length;
  const conversion = all.length ? (funnel.at(-1)!.count / all.length) * 100 : 0;
  const plain: Record<string, string | undefined> = { range: days === 30 ? undefined : String(days), product, stage, contact };
  const filtered = !!(product || stage || contact || days !== 30);

  return (
    <div className="animate-fade-up">
      <PageHeader title="Abandoned carts & funnels" sub="Where shoppers drop off, and who to win back. Recovery messages are copied for you to send — nothing is sent automatically." />

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Kpi label="Abandoned today" value={todayCount} sub="picked an option, didn't book" icon={<ShoppingCart className="h-4 w-4" />} />
        <Kpi label="Abandoned value · 7 days" value={money(weekAgg._sum.itemPrice ?? 0)} sub={`${weekAgg._count} carts`} icon={<Zap className="h-4 w-4" />} />
        <Kpi
          label="Top drop-off stage"
          value={<span className="text-lg sm:text-xl">{topDrop && topDrop.n ? STAGE_LABEL[topDrop.stage] : "—"}</span>}
          sub={topDrop && abandonedTotal ? `${pct((topDrop.n / abandonedTotal) * 100)} of exits stop here` : undefined}
          icon={<TrendingDown className="h-4 w-4" />}
        />
        <Kpi label="Journey conversion" value={pct(conversion)} sub={`${all.length.toLocaleString("en-IN")} journeys in ${days === 1 ? "24 hours" : `${days} days`}`} icon={<UserRound className="h-4 w-4" />} />
      </div>

      <div className="mt-5 rounded-2xl border border-ink-100 bg-white p-3 shadow-soft">
        <FilterForm action="/admin/funnels">
          <PillSelect name="range" defaultValue={String(days)} active={days !== 30} aria-label="Period">
            <option value="1">Today</option>
            <option value="7">Last 7 days</option>
            <option value="30">Last 30 days</option>
            <option value="90">Last 90 days</option>
          </PillSelect>
          <PillSelect name="product" defaultValue={product ?? ""} active={!!product} aria-label="Product">
            <option value="">All products</option>
            {PRODUCTS.map((p) => (
              <option key={p} value={p}>
                {PRODUCT_LABEL[p]}
              </option>
            ))}
          </PillSelect>
          <PillSelect name="stage" defaultValue={stage ?? ""} active={!!stage} aria-label="Left off at">
            <option value="">Any stage</option>
            {STAGES.slice(0, -1).map((s) => (
              <option key={s} value={s}>
                Left at: {STAGE_LABEL[s]}
              </option>
            ))}
          </PillSelect>
          <PillSelect name="contact" defaultValue={contact ?? ""} active={!!contact} aria-label="Contact info">
            <option value="">With or without contact</option>
            <option value="yes">Has email or phone</option>
            <option value="no">Anonymous only</option>
          </PillSelect>
          {filtered && (
            <Link href="/admin/funnels" className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-ink-500 hover:bg-ink-100 hover:text-ink-800">
              <X className="h-4 w-4" /> Clear
            </Link>
          )}
        </FilterForm>
      </div>

      <Panel title={`Funnel · ${product ? PRODUCT_LABEL[product] : "all products"}`} sub="Journeys started in the period, by furthest step reached" className="mt-5">
        <FunnelChart data={funnel} />
      </Panel>

      <div className="mb-3 mt-8 flex items-end justify-between">
        <div>
          <h2 className="text-lg font-bold text-ink-900">Journeys that didn&apos;t book</h2>
          <p className="text-sm text-ink-500">Most recent first · {total.toLocaleString("en-IN")} total</p>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-2xl border border-ink-100 bg-white shadow-soft">
          <Empty icon={<ShoppingCart className="h-6 w-6" />} title="No abandoned journeys" body="Nobody dropped off with these filters — or try a longer period." />
        </div>
      ) : (
        <>
          <ul className="space-y-2.5 md:hidden">
            {rows.map((s) => (
              <li key={s.id} className="rounded-2xl border border-ink-100 bg-white p-4 shadow-soft">
                <Link href={`/admin/funnels/${s.id}`} className="flex items-start gap-3">
                  <ProductIcon product={s.product} />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold text-ink-900">{s.name ?? s.email ?? "Anonymous visitor"}</p>
                    <p className="truncate text-xs text-ink-500">{s.itemLabel ?? s.searchLabel ?? "—"}</p>
                  </div>
                  <span className="text-xs text-ink-400">{timeAgo(s.updatedAt)}</span>
                </Link>
                <div className="mt-3 flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 text-xs text-ink-600">
                    <StageDots stage={s.stage} /> {STAGE_LABEL[s.stage]}
                  </span>
                  <CopyButton text={recoveryMessage(s, settings["brand.supportPhone"])} label="Copy message" toastText="Recovery message copied" />
                </div>
              </li>
            ))}
          </ul>
          <Table className="hidden md:block" minWidth={980} fixed>
            <thead>
              <tr>
                <Th className="w-24">When</Th>
                <Th className="w-[19%]">Customer</Th>
                <Th className="w-[17%]">Searched</Th>
                <Th>Last item</Th>
                <Th className="w-44">Left off at</Th>
                <Th right className="w-[19rem]">Actions</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((s) => {
                const known = s.name || s.email || s.phone;
                return (
                  <Tr key={s.id}>
                    <Td className="whitespace-nowrap text-ink-600">{timeAgo(s.updatedAt)}</Td>
                    <Td>
                      {known ? (
                        <>
                          <span className="block truncate font-semibold text-ink-900">{s.name ?? s.email}</span>
                          <span className="block truncate text-xs text-ink-500">{[s.name ? s.email : null, s.phone].filter(Boolean).join(" · ") || "—"}</span>
                        </>
                      ) : (
                        <span className="flex items-center gap-2 text-ink-500">
                          {s.device === "Mobile" ? <Smartphone className="h-4 w-4" /> : <Laptop className="h-4 w-4" />}
                          <span>
                            <span className="block font-medium">Anonymous visitor</span>
                            <span className="block text-xs text-ink-400">{s.device ?? "Unknown device"}</span>
                          </span>
                        </span>
                      )}
                    </Td>
                    <Td>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <ProductIcon product={s.product} size="sm" />
                        <span className="truncate font-medium text-ink-800">{s.searchLabel ?? "—"}</span>
                      </span>
                    </Td>
                    <Td>
                      {s.itemLabel ? (
                        <>
                          <span className="block truncate text-ink-800">{s.itemLabel}</span>
                          {s.itemPrice != null && <span className="block text-xs font-semibold text-ink-900 tabular">{money(s.itemPrice)}</span>}
                        </>
                      ) : (
                        <span className="text-ink-400">Didn&apos;t pick one</span>
                      )}
                    </Td>
                    <Td>
                      <span className="flex flex-col gap-1.5">
                        <StageDots stage={s.stage} />
                        <span className="truncate text-xs font-medium text-ink-700">{STAGE_LABEL[s.stage]}</span>
                      </span>
                    </Td>
                    <Td right>
                      <span className="inline-flex items-center gap-2">
                        <Link href={`/admin/funnels/${s.id}`} className="inline-flex h-9 items-center whitespace-nowrap rounded-xl px-2.5 text-xs font-semibold text-brand-700 hover:bg-brand-50">
                          View journey
                        </Link>
                        <CopyButton text={recoveryMessage(s, settings["brand.supportPhone"])} label="Copy message" toastText="Recovery message copied — paste it into WhatsApp or email" />
                      </span>
                    </Td>
                  </Tr>
                );
              })}
            </tbody>
          </Table>
          <Pagination base="/admin/funnels" sp={plain} page={page} pageSize={PAGE_SIZE} total={total} />
        </>
      )}
    </div>
  );
}
