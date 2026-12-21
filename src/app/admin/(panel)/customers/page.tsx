import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Users, X } from "lucide-react";
import { db } from "@/lib/db";
import { fmtDate, money, timeAgo } from "@/lib/format";
import { pageOf, sp1, PAGE_SIZE, type SP } from "@/lib/admin/queries";
import { FilterForm, PillSelect } from "@/components/admin/client";
import { Empty, PageHeader, Pagination, Table, Td, Th, Tr } from "@/components/admin/ui";

export const metadata = { title: "Customers" };

export default async function CustomersPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = sp1(sp, "q");
  const sort = sp1(sp, "sort") ?? "recent";
  const page = pageOf(sp);
  const where: Prisma.UserWhereInput = {
    role: "CUSTOMER",
    ...(q ? { OR: [{ name: { contains: q } }, { email: { contains: q.toLowerCase() } }, { phone: { contains: q.replace(/\D/g, "") || q } }] } : {}),
  };
  const users = await db.user.findMany({ where, select: { id: true, name: true, email: true, phone: true, createdAt: true, active: true } });
  const stats = await db.booking.groupBy({
    by: ["userId"],
    where: { userId: { in: users.map((u) => u.id) }, status: "CONFIRMED" },
    _count: true,
    _sum: { total: true },
    _max: { createdAt: true },
  });
  const byId = new Map(stats.map((s) => [s.userId, s]));
  const rows = users
    .map((u) => {
      const s = byId.get(u.id);
      return { ...u, count: s?._count ?? 0, ltv: s?._sum.total ?? 0, last: s?._max.createdAt ?? null };
    })
    .sort((a, b) =>
      sort === "ltv" ? b.ltv - a.ltv : sort === "bookings" ? b.count - a.count : sort === "new" ? b.createdAt.getTime() - a.createdAt.getTime() : (b.last?.getTime() ?? 0) - (a.last?.getTime() ?? 0),
    );
  const total = rows.length;
  const pageRows = rows.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const ltv = rows.reduce((a, r) => a + r.ltv, 0);
  const repeat = rows.filter((r) => r.count > 1).length;

  return (
    <div className="animate-fade-up">
      <PageHeader title="Customers" sub={`${total.toLocaleString("en-IN")} B2C customers · ${money(ltv)} lifetime value · ${repeat} repeat bookers`} />
      <div className="mb-4 rounded-2xl border border-ink-100 bg-white p-3 shadow-soft">
        <FilterForm action="/admin/customers">
          <input name="q" defaultValue={q} placeholder="Name, email or phone…" aria-label="Search customers" className="h-10 w-full rounded-full border border-ink-200 px-4 text-sm focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-500/15 sm:w-72" />
          <PillSelect name="sort" defaultValue={sort} aria-label="Sort">
            <option value="recent">Recently booked</option>
            <option value="ltv">Highest lifetime value</option>
            <option value="bookings">Most bookings</option>
            <option value="new">Newest sign-ups</option>
          </PillSelect>
          {q && (
            <Link href="/admin/customers" className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-ink-500 hover:bg-ink-100">
              <X className="h-4 w-4" /> Clear
            </Link>
          )}
        </FilterForm>
      </div>
      {pageRows.length === 0 ? (
        <div className="rounded-2xl border border-ink-100 bg-white shadow-soft">
          <Empty icon={<Users className="h-6 w-6" />} title="No customers found" body={q ? `Nobody matches “${q}”.` : "Customers appear here once they sign up or book."} />
        </div>
      ) : (
        <>
          <Table minWidth={760}>
            <thead>
              <tr>
                <Th>Customer</Th>
                <Th>Phone</Th>
                <Th right>Bookings</Th>
                <Th right>Lifetime value</Th>
                <Th>Last booking</Th>
                <Th>Joined</Th>
              </tr>
            </thead>
            <tbody>
              {pageRows.map((u) => (
                <Tr key={u.id}>
                  <Td>
                    <Link href={`/admin/customers/${u.id}`} className="flex items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-50 text-xs font-bold text-brand-700">
                        {u.name
                          .split(" ")
                          .map((x) => x[0])
                          .slice(0, 2)
                          .join("")}
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate font-semibold text-ink-900 hover:text-brand-700">{u.name}</span>
                        <span className="block truncate text-xs text-ink-500">{u.email}</span>
                      </span>
                    </Link>
                  </Td>
                  <Td className="text-ink-600 tabular">{u.phone ?? "—"}</Td>
                  <Td right className="font-semibold text-ink-900">
                    {u.count}
                  </Td>
                  <Td right className="font-semibold text-ink-900">
                    {money(u.ltv)}
                  </Td>
                  <Td className="text-ink-600">{u.last ? timeAgo(u.last) : <span className="text-ink-400">Never</span>}</Td>
                  <Td className="text-ink-500">{fmtDate(u.createdAt, { day: "numeric", month: "short", year: "numeric" })}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pagination base="/admin/customers" sp={{ q, sort: sort === "recent" ? undefined : sort }} page={page} pageSize={PAGE_SIZE} total={total} />
        </>
      )}
    </div>
  );
}
