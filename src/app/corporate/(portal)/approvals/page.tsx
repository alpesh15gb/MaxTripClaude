import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, Car, ClipboardCheck, Hotel, Plane, ShieldCheck, UserRound } from "lucide-react";
import type { Prisma } from "@prisma/client";
import { requireCorporate } from "@/lib/auth";
import { db } from "@/lib/db";
import { approvalScope, travellerName, violationsOf } from "@/lib/corporate/data";
import { fmtDate, fmtDateTime, money, timeAgo } from "@/lib/format";
import { Badge, Card, EmptyState } from "@/components/ui";
import { paymentFingerprint } from "@/lib/booking/service";
import { ApprovalButtons } from "@/components/corporate/approval-buttons";
import { ApprovalResult } from "@/components/corporate/approval-result";
import { Avatar, PageHeader, StatusBadge, Table, Tabs, Td } from "@/components/corporate/ui";

export const metadata: Metadata = { title: "Approvals" };

const PRODUCT_ICON = { FLIGHT: Plane, HOTEL: Hotel, CAB: Car, INSURANCE: ShieldCheck } as const;

export default async function ApprovalsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const user = await requireCorporate(["CORP_ADMIN", "CORP_APPROVER"]);
  const tab = sp.tab === "approved" || sp.tab === "rejected" ? sp.tab : "pending";

  // History: decisions in this company; approvers see the ones they made or that concern their reports.
  const historyBase: Prisma.BookingWhereInput =
    user.role === "CORP_ADMIN"
      ? { companyId: user.companyId!, approvedAt: { not: null } }
      : { companyId: user.companyId!, approvedAt: { not: null }, OR: [{ approvedById: user.id }, { traveller: { approverId: user.id } }] };
  const approvedWhere: Prisma.BookingWhereInput = { ...historyBase, status: { not: "REJECTED" } };
  const rejectedWhere: Prisma.BookingWhereInput = { ...historyBase, status: "REJECTED" };

  const [pendingCount, approvedCount, rejectedCount] = await Promise.all([
    db.booking.count({ where: approvalScope(user) }),
    db.booking.count({ where: approvedWhere }),
    db.booking.count({ where: rejectedWhere }),
  ]);

  const include = { traveller: { include: { approver: true } }, user: true, approvedBy: true } as const;
  const pending = tab === "pending" ? await db.booking.findMany({ where: approvalScope(user), include, orderBy: { createdAt: "asc" } }) : [];
  const history =
    tab !== "pending" ? await db.booking.findMany({ where: tab === "approved" ? approvedWhere : rejectedWhere, include, orderBy: { approvedAt: "desc" }, take: 100 }) : [];

  return (
    <div className="animate-fade-up">
      <PageHeader
        title="Approvals"
        sub={
          user.role === "CORP_ADMIN"
            ? "Trip requests from anyone in your company that need a decision."
            : "Trip requests from people who report to you. Approving books the trip and bills the company."
        }
      />
      <ApprovalResult user={user} decided={sp.decided} error={sp.error} />
      <Tabs
        active={tab}
        tabs={[
          { key: "pending", label: "Pending", href: "/corporate/approvals", count: pendingCount },
          { key: "approved", label: "Approved", href: "/corporate/approvals?tab=approved", count: approvedCount },
          { key: "rejected", label: "Rejected", href: "/corporate/approvals?tab=rejected", count: rejectedCount },
        ]}
      />

      {tab === "pending" &&
        (pending.length ? (
          <div className="space-y-4">
            {pending.map((b) => {
              const v = violationsOf(b);
              const Icon = PRODUCT_ICON[b.product as keyof typeof PRODUCT_ICON] ?? Plane;
              const name = travellerName(b);
              const bookedBySomeoneElse = b.user && b.traveller && b.user.id !== b.traveller.id;
              return (
                <Card key={b.id} className="overflow-hidden">
                  <div className="grid gap-5 p-5 lg:grid-cols-[1fr_auto] lg:items-start">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-3">
                        <Avatar name={name} className="h-10 w-10 text-xs" />
                        <div className="min-w-0">
                          <p className="font-bold text-ink-900">{name}</p>
                          <p className="text-xs text-ink-500">
                            {[b.traveller?.department, b.traveller?.employeeCode].filter(Boolean).join(" · ") || "Employee"}
                          </p>
                        </div>
                        <Badge tone="attention" className="ml-auto lg:ml-2">
                          Requested {timeAgo(b.createdAt)}
                        </Badge>
                      </div>
                      <div className="mt-4 flex items-start gap-3 rounded-xl bg-ink-50 p-3.5">
                        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white text-brand-600 shadow-sm">
                          <Icon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-ink-900">{b.title}</p>
                          <p className="mt-0.5 text-sm text-ink-500">{b.subtitle}</p>
                          <p className="mt-1 text-xs text-ink-500">
                            Travel {b.travelDate ? fmtDate(b.travelDate, { weekday: "short", day: "numeric", month: "short", year: "numeric" }) : "—"} · Ref {b.ref}
                          </p>
                        </div>
                        <div className="text-right">
                          <p className="text-lg font-extrabold text-ink-900 tabular">{money(b.total)}</p>
                          <Link href={`/booking/${b.id}`} className="text-xs font-semibold text-brand-700 hover:underline">
                            Full details
                          </Link>
                        </div>
                      </div>
                      {v.length > 0 ? (
                        <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 px-3.5 py-3">
                          <p className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-amber-800">
                            <AlertTriangle className="h-3.5 w-3.5" /> Outside policy
                          </p>
                          <ul className="mt-1.5 space-y-1 text-sm text-amber-900">
                            {v.map((x) => (
                              <li key={x}>• {x}</li>
                            ))}
                          </ul>
                        </div>
                      ) : (
                        <p className="mt-3 text-sm text-ink-500">Within policy — your company asks for approval on every trip.</p>
                      )}
                      <p className="mt-3 flex items-center gap-1.5 text-xs text-ink-500">
                        <UserRound className="h-3.5 w-3.5" />
                        Requested by {b.user?.name ?? b.contactName ?? "—"}
                        {bookedBySomeoneElse ? ` for ${b.traveller!.name}` : ""}
                        {b.traveller?.approver ? ` · Approver: ${b.traveller.approver.name}` : ""}
                      </p>
                    </div>
                    <div className="border-t border-ink-100 pt-4 lg:w-60 lg:border-0 lg:pt-0">
                      <ApprovalButtons bookingId={b.id} seen={paymentFingerprint(b)} returnTo="/corporate/approvals" stack />
                      <p className="mt-1 text-center text-[11px] leading-relaxed text-ink-400">Approving charges {money(b.total)} to the company and books it right away.</p>
                    </div>
                  </div>
                </Card>
              );
            })}
          </div>
        ) : (
          <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title="You're all caught up" body="When someone books a trip that needs your sign-off, it shows up here. We'll keep the oldest request at the top." />
        ))}

      {tab !== "pending" &&
        (history.length ? (
          <Card className="overflow-hidden">
            <Table head={["Traveller", "Trip", "Amount", "Decided", "By", "Note", "Status"]}>
              {history.map((b) => {
                const note = tab === "rejected" ? (b.failureReason !== "Rejected by approver" ? b.failureReason : null) : b.approvalNote ?? (b.failureReason?.startsWith("Approved: ") ? b.failureReason.slice(10) : null);
                return (
                  <tr key={b.id} className="transition hover:bg-ink-50/60">
                    <Td>
                      <div className="flex items-center gap-2.5">
                        <Avatar name={travellerName(b)} />
                        <span className="font-semibold text-ink-900">{travellerName(b)}</span>
                      </div>
                    </Td>
                    <Td>
                      <Link href={`/booking/${b.id}`} className="font-semibold text-ink-900 hover:text-brand-700">
                        {b.title}
                      </Link>
                      <p className="text-xs text-ink-500">
                        {b.ref} · {b.travelDate ? fmtDate(b.travelDate) : "—"}
                      </p>
                    </Td>
                    <Td className="font-bold tabular">{money(b.total)}</Td>
                    <Td className="whitespace-nowrap text-ink-600">{b.approvedAt ? fmtDateTime(b.approvedAt) : "—"}</Td>
                    <Td className="text-ink-600">{b.approvedBy?.name ?? "—"}</Td>
                    <Td className="max-w-56 whitespace-normal text-ink-600">{note ? <span className="line-clamp-2">{note}</span> : <span className="text-ink-300">—</span>}</Td>
                    <Td>
                      <StatusBadge status={b.status} />
                    </Td>
                  </tr>
                );
              })}
            </Table>
          </Card>
        ) : (
          <EmptyState icon={<ClipboardCheck className="h-6 w-6" />} title={tab === "approved" ? "No approvals yet" : "Nothing rejected"} body="Decisions you and your colleagues make will be listed here." />
        ))}
    </div>
  );
}
