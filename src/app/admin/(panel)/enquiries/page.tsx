import { requireAdmin } from "@/lib/auth";
import Link from "next/link";
import type { Prisma } from "@prisma/client";
import { Inbox, Stamp, TreePalm, X, PhoneCall } from "lucide-react";
import { has } from "@/lib/contains";
import { db } from "@/lib/db";
import { timeAgo } from "@/lib/format";
import { pageOf, sp1, PAGE_SIZE, type SP } from "@/lib/admin/queries";
import { ENQUIRY_STATUSES, ENQUIRY_STATUS_LABEL, type EnquiryStatus } from "@/lib/enquiry-options";
import { FilterForm, PillSelect } from "@/components/admin/client";
import { Empty, PageHeader, Pagination, Table, Td, Th, Tr } from "@/components/admin/ui";
import { EnquiryBadge } from "@/components/admin/enquiry-badge";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Enquiries" };

export default async function EnquiriesPage({ searchParams }: { searchParams: Promise<SP> }) {
  await requireAdmin();
  const sp = await searchParams;
  const q = sp1(sp, "q");
  const kind = sp1(sp, "kind");
  const status = sp1(sp, "status") ?? "OPEN";
  const page = pageOf(sp);
  const where: Prisma.EnquiryWhereInput = {
    ...(kind === "TOUR" || kind === "VISA" || kind === "BOOKING" ? { kind } : {}),
    ...(status === "OPEN" ? { status: { in: ["NEW", "CONTACTED", "QUOTED"] } } : ENQUIRY_STATUSES.includes(status as EnquiryStatus) ? { status } : {}),
    ...(q ? { OR: [{ name: has(q) }, { email: { contains: q.toLowerCase() } }, { phone: { contains: q.replace(/\D/g, "") || q } }, { ref: { contains: q.toUpperCase() } }, { summary: has(q) }] } : {}),
  };
  const [rows, total, counts] = await Promise.all([
    db.enquiry.findMany({ where, orderBy: { createdAt: "desc" }, skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }),
    db.enquiry.count({ where }),
    db.enquiry.groupBy({ by: ["status"], _count: true }),
  ]);
  const c = Object.fromEntries(counts.map((x) => [x.status, x._count])) as Record<string, number>;
  const params = { q, kind, status: sp1(sp, "status") };

  return (
    <div className="animate-fade-up">
      <PageHeader title="Enquiries" sub={`Tour package and visa requests from the website · ${c.NEW ?? 0} new, ${(c.CONTACTED ?? 0) + (c.QUOTED ?? 0)} in progress`} />
      <div className="mb-4 rounded-2xl border border-ink-100 bg-white p-3 shadow-soft">
        <FilterForm action={adminHref("/admin/enquiries")}>
          <input name="q" defaultValue={q} placeholder="Name, phone, email, place or reference…" aria-label="Search enquiries" className="h-10 w-full rounded-full border border-ink-200 px-4 text-sm focus:border-brand-400 focus:outline-none focus:ring-4 focus:ring-brand-500/15 sm:w-80" />
          <PillSelect name="kind" defaultValue={kind ?? ""} aria-label="Type">
            <option value="">Tours and visas</option>
            <option value="TOUR">Tour packages</option>
            <option value="VISA">Visas</option>
            <option value="BOOKING">Booking requests</option>
          </PillSelect>
          <PillSelect name="status" defaultValue={status} aria-label="Status">
            <option value="OPEN">Open</option>
            {ENQUIRY_STATUSES.map((s) => (
              <option key={s} value={s}>
                {ENQUIRY_STATUS_LABEL[s]}
              </option>
            ))}
            <option value="ALL">All</option>
          </PillSelect>
          {(q || kind || sp1(sp, "status")) && (
            <Link href={adminHref("/admin/enquiries")} className="inline-flex h-10 items-center gap-1 rounded-full px-3 text-sm font-semibold text-ink-500 hover:bg-ink-100">
              <X className="h-4 w-4" /> Clear
            </Link>
          )}
        </FilterForm>
      </div>
      {rows.length === 0 ? (
        <div className="rounded-2xl border border-ink-100 bg-white shadow-soft">
          <Empty icon={<Inbox className="h-6 w-6" />} title="No enquiries here" body={q ? `Nothing matches “${q}”.` : "Requests from the Tour Packages and Visa pages appear here."} />
        </div>
      ) : (
        <>
          <Table minWidth={820}>
            <thead>
              <tr>
                <Th>Enquiry</Th>
                <Th>Customer</Th>
                <Th>Mobile</Th>
                <Th>Status</Th>
                <Th>Received</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((e) => (
                <Tr key={e.id}>
                  <Td>
                    <Link href={adminHref(`/admin/enquiries/${e.id}`)} className="flex items-center gap-3">
                      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-brand-50 text-brand-600">
                        {e.kind === "VISA" ? <Stamp className="h-4 w-4" /> : e.kind === "BOOKING" ? <PhoneCall className="h-4 w-4" /> : <TreePalm className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0">
                        <span className="block max-w-md truncate font-semibold text-ink-900">{e.summary}</span>
                        <span className="block font-mono text-xs text-ink-500">{e.ref}</span>
                      </span>
                    </Link>
                  </Td>
                  <Td>
                    <span className="block font-semibold text-ink-900">{e.name}</span>
                    <span className="block text-xs text-ink-500">{e.email}</span>
                  </Td>
                  <Td className="whitespace-nowrap">
                    <a href={`tel:+91${e.phone}`} className="font-semibold text-brand-700 hover:underline">
                      +91 {e.phone}
                    </a>
                  </Td>
                  <Td>
                    <EnquiryBadge status={e.status} />
                  </Td>
                  <Td className="whitespace-nowrap text-ink-600">{timeAgo(e.createdAt)}</Td>
                </Tr>
              ))}
            </tbody>
          </Table>
          <Pagination base={adminHref("/admin/enquiries")} sp={params} page={page} pageSize={PAGE_SIZE} total={total} />
        </>
      )}
    </div>
  );
}
