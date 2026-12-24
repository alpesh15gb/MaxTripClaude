import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Mail, Phone } from "lucide-react";
import { db } from "@/lib/db";
import { fmtDate, money } from "@/lib/format";
import { marginOf, PRODUCT_LABEL, signed, STAGE_LABEL } from "@/lib/admin/constants";
import { Dl, Kpi, PageHeader, Panel, ProductIcon, StageDots, StatusBadge, Table, Td, Th, Tr } from "@/components/admin/ui";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Customer" };

export default async function CustomerDetail({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const u = await db.user.findUnique({ where: { id } });
  if (!u || u.role !== "CUSTOMER") notFound();
  const [bookings, journeys] = await Promise.all([
    db.booking.findMany({ where: { OR: [{ userId: u.id }, { contactEmail: u.email }], status: { not: "DRAFT" } }, orderBy: { createdAt: "desc" } }),
    db.funnelSession.findMany({ where: { OR: [{ userId: u.id }, { email: u.email }], completed: false }, orderBy: { updatedAt: "desc" }, take: 5 }),
  ]);
  const confirmed = bookings.filter((b) => b.status === "CONFIRMED");
  const ltv = confirmed.reduce((a, b) => a + b.total, 0);
  const margin = confirmed.reduce((a, b) => a + marginOf(b), 0);
  const fav = Object.entries(confirmed.reduce<Record<string, number>>((a, b) => ((a[b.product] = (a[b.product] ?? 0) + 1), a), {})).sort((a, b) => b[1] - a[1])[0];

  return (
    <div className="animate-fade-up">
      <PageHeader back={{ href: adminHref("/admin/customers"), label: "Customers" }} title={u.name} sub={`Customer since ${fmtDate(u.createdAt, { day: "numeric", month: "long", year: "numeric" })}`} />
      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Kpi label="Lifetime value" value={money(ltv)} sub={`${confirmed.length} confirmed`} />
        <Kpi label="Margin earned" value={signed(margin)} />
        <Kpi label="Avg order" value={money(confirmed.length ? ltv / confirmed.length : 0)} />
        <Kpi label="Favourite product" value={fav ? PRODUCT_LABEL[fav[0]] : "—"} />
      </div>
      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <h2 className="mb-3 text-lg font-bold text-ink-900">Bookings</h2>
          {bookings.length === 0 ? (
            <p className="rounded-2xl border border-dashed border-ink-200 bg-white p-8 text-center text-sm text-ink-500">No bookings yet.</p>
          ) : (
            <Table minWidth={640}>
              <thead>
                <tr>
                  <Th>Booking</Th>
                  <Th>Travel</Th>
                  <Th right>Total</Th>
                  <Th>Status</Th>
                </tr>
              </thead>
              <tbody>
                {bookings.map((b) => (
                  <Tr key={b.id}>
                    <Td>
                      <Link href={adminHref(`/admin/bookings/${b.id}`)} className="flex items-center gap-3">
                        <ProductIcon product={b.product} />
                        <span className="min-w-0">
                          <span className="block truncate font-semibold text-ink-900">{b.title}</span>
                          <span className="block font-mono text-xs text-ink-500">{b.ref}</span>
                        </span>
                      </Link>
                    </Td>
                    <Td className="whitespace-nowrap text-ink-600">{b.travelDate ? fmtDate(b.travelDate, { day: "numeric", month: "short", year: "2-digit" }) : "—"}</Td>
                    <Td right className="font-semibold">
                      {money(b.total)}
                    </Td>
                    <Td>
                      <StatusBadge status={b.status} />
                    </Td>
                  </Tr>
                ))}
              </tbody>
            </Table>
          )}
        </div>
        <div className="space-y-5">
          <Panel title="Contact">
            <Dl
              cols={1}
              items={[
                [
                  "Email",
                  <a key="e" href={`mailto:${u.email}`} className="inline-flex items-center gap-1.5 hover:text-brand-700">
                    <Mail className="h-3.5 w-3.5 text-ink-400" /> {u.email}
                  </a>,
                ],
                [
                  "Mobile",
                  u.phone ? (
                    <a key="p" href={`tel:${u.phone}`} className="inline-flex items-center gap-1.5 hover:text-brand-700">
                      <Phone className="h-3.5 w-3.5 text-ink-400" /> {u.phone}
                    </a>
                  ) : (
                    "—"
                  ),
                ],
                ["Account", u.active ? "Active" : "Disabled"],
              ]}
            />
          </Panel>
          <Panel title="Unfinished journeys" sub="Things they looked at but didn't book">
            {journeys.length === 0 ? (
              <p className="text-sm text-ink-400">None — nice.</p>
            ) : (
              <ul className="-mx-2 space-y-1">
                {journeys.map((j) => (
                  <li key={j.id}>
                    <Link href={adminHref(`/admin/funnels/${j.id}`)} className="block rounded-xl px-2 py-2 hover:bg-ink-50">
                      <span className="block truncate text-sm font-semibold text-ink-900">{j.itemLabel ?? j.searchLabel ?? PRODUCT_LABEL[j.product]}</span>
                      <span className="mt-1 flex items-center gap-2 text-xs text-ink-500">
                        <StageDots stage={j.stage} /> {STAGE_LABEL[j.stage]}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        </div>
      </div>
    </div>
  );
}
