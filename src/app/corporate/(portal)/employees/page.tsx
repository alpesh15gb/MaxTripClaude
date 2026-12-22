import type { Metadata } from "next";
import Link from "next/link";
import { Pencil, Search, Upload, UserPlus, Users } from "lucide-react";
import { requireCorporate } from "@/lib/auth";
import { db } from "@/lib/db";
import { ROLE_LABEL } from "@/lib/corporate/data";
import { emailEnabled } from "@/lib/email";
import { cn } from "@/lib/format";
import { Alert, Badge, Card, EmptyState, Input, Select } from "@/components/ui";
import { Drawer } from "@/components/corporate/drawer";
import { BulkImportForm, EmployeeForm } from "@/components/corporate/employee-forms";
import { Avatar, PageHeader, Table, Td } from "@/components/corporate/ui";
import { toggleActiveAction } from "@/app/corporate/_actions/employees";

export const metadata: Metadata = { title: "Employees" };

const ROLE_TONE = { CORP_ADMIN: "brand", CORP_APPROVER: "info", CORP_TRAVELLER: "neutral" } as const;

export default async function EmployeesPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const admin = await requireCorporate(["CORP_ADMIN"]);
  const companyId = admin.companyId!;
  const q = sp.q?.trim();
  const roleFilter = ["CORP_ADMIN", "CORP_APPROVER", "CORP_TRAVELLER"].includes(sp.role ?? "") ? sp.role : undefined;
  const statusFilter = sp.status === "inactive" ? false : sp.status === "all" ? undefined : true;

  const [all, counts] = await Promise.all([
    db.user.findMany({ where: { companyId }, include: { approver: { select: { name: true } } }, orderBy: [{ active: "desc" }, { name: "asc" }] }),
    db.booking.groupBy({ by: ["travellerUserId"], where: { companyId, status: "CONFIRMED" }, _count: true }),
  ]);
  const trips = new Map(counts.map((c) => [c.travellerUserId, c._count]));
  const list = all.filter(
    (u) =>
      (statusFilter === undefined || u.active === statusFilter) &&
      (!roleFilter || u.role === roleFilter) &&
      (!q || [u.name, u.email, u.employeeCode, u.department, u.costCenter].some((x) => x?.toLowerCase().includes(q.toLowerCase()))),
  );
  const approvers = all.filter((u) => u.active && (u.role === "CORP_APPROVER" || u.role === "CORP_ADMIN")).map((u) => ({ id: u.id, name: u.name, role: u.role }));
  const departments = [...new Set(all.map((u) => u.department).filter((d): d is string => !!d))].sort();
  const activeCount = all.filter((u) => u.active).length;

  const editing = sp.edit ? all.find((u) => u.id === sp.edit) : undefined;
  const banner = sp.saved
    ? { tone: "success" as const, text: `Saved changes for ${all.find((u) => u.id === sp.saved)?.name ?? "the employee"}.` }
    : sp.deactivated
      ? { tone: "info" as const, text: `${all.find((u) => u.id === sp.deactivated)?.name ?? "The employee"} is deactivated and can no longer sign in or book.` }
      : sp.reactivated
        ? { tone: "success" as const, text: `${all.find((u) => u.id === sp.reactivated)?.name ?? "The employee"} is active again.` }
        : sp.error === "self"
          ? { tone: "error" as const, text: "You can't deactivate your own account." }
          : sp.error
            ? { tone: "error" as const, text: "That employee isn't part of your company." }
            : null;

  return (
    <div>
      <PageHeader
        title="Employees"
        sub={`${activeCount} active of ${all.length} people at ${admin.company.name}. Set who can book, who approves and how costs are tagged.`}
        action={
          <>
            <Link href="/corporate/employees?import=1" scroll={false} className="inline-flex h-11 items-center gap-2 rounded-xl border border-ink-200 bg-white px-4 text-sm font-semibold text-ink-800 shadow-soft hover:bg-ink-50">
              <Upload className="h-4 w-4" /> Bulk import
            </Link>
            <Link href="/corporate/employees?new=1" scroll={false} className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-600 px-4 text-sm font-semibold text-white shadow-glow hover:bg-brand-700">
              <UserPlus className="h-4 w-4" /> Add employee
            </Link>
          </>
        }
      />
      {banner && (
        <Alert tone={banner.tone} className="mb-5">
          {banner.text}
        </Alert>
      )}

      <Card className="mb-5 p-4">
        <form method="get" className="flex flex-col gap-3 sm:flex-row" role="search" aria-label="Filter employees">
          <div className="relative flex-1">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
            <Input name="q" defaultValue={q} placeholder="Search name, email, code or department" className="pl-10" aria-label="Search employees" />
          </div>
          <Select name="role" defaultValue={roleFilter ?? ""} className="sm:w-44" aria-label="Role">
            <option value="">All roles</option>
            <option value="CORP_TRAVELLER">Travellers</option>
            <option value="CORP_APPROVER">Approvers</option>
            <option value="CORP_ADMIN">Admins</option>
          </Select>
          <Select name="status" defaultValue={sp.status ?? ""} className="sm:w-40" aria-label="Status">
            <option value="">Active</option>
            <option value="inactive">Deactivated</option>
            <option value="all">Everyone</option>
          </Select>
          <button type="submit" className="inline-flex h-11 items-center justify-center rounded-xl bg-ink-900 px-5 text-sm font-semibold text-white hover:bg-ink-800">
            Search
          </button>
        </form>
      </Card>

      {list.length ? (
        <Card className="overflow-hidden">
          <Table head={["Employee", "Code", "Department", "Cost centre", "Role", "Approver", "Trips", "Status", ""]}>
            {list.map((u) => (
              <tr key={u.id} className={cn("transition hover:bg-ink-50/60", !u.active && "opacity-60")}>
                <Td>
                  <div className="flex items-center gap-3">
                    <Avatar name={u.name} className="h-9 w-9" />
                    <div className="min-w-0">
                      <p className="font-semibold text-ink-900">
                        {u.name}
                        {u.id === admin.id && <span className="ml-1.5 text-xs font-medium text-ink-400">(you)</span>}
                      </p>
                      <p className="truncate text-xs text-ink-500">{u.email}</p>
                    </div>
                  </div>
                </Td>
                <Td className="font-mono text-xs text-ink-700">{u.employeeCode ?? <span className="text-ink-300">—</span>}</Td>
                <Td className="text-ink-700">{u.department ?? <span className="text-ink-300">—</span>}</Td>
                <Td className="font-mono text-xs text-ink-700">{u.costCenter ?? <span className="text-ink-300">—</span>}</Td>
                <Td>
                  <Badge tone={ROLE_TONE[u.role as keyof typeof ROLE_TONE] ?? "neutral"}>{ROLE_LABEL[u.role] ?? u.role}</Badge>
                </Td>
                <Td className="text-ink-700">{u.approver?.name ?? <span className="text-ink-300">—</span>}</Td>
                <Td className="tabular text-ink-700">{trips.get(u.id) ?? 0}</Td>
                <Td>{!u.active ? <Badge tone="neutral">Deactivated</Badge> : u.emailPending && !u.passwordHash ? <Badge tone="attention">Invited</Badge> : <Badge tone="positive" dot>Active</Badge>}</Td>
                <Td>
                  <div className="flex items-center justify-end gap-1">
                    <Link href={`/corporate/employees?edit=${u.id}`} scroll={false} className="inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-ink-600 hover:bg-white hover:text-brand-700" aria-label={`Edit ${u.name}`}>
                      <Pencil className="h-3.5 w-3.5" /> Edit
                    </Link>
                    {u.id !== admin.id && (
                      <form action={toggleActiveAction}>
                        <input type="hidden" name="id" value={u.id} />
                        <button type="submit" className={cn("h-9 rounded-lg px-2.5 text-xs font-semibold", u.active ? "text-rose-700 hover:bg-rose-50" : "text-emerald-700 hover:bg-emerald-50")}>
                          {u.active ? "Deactivate" : "Reactivate"}
                        </button>
                      </form>
                    )}
                  </div>
                </Td>
              </tr>
            ))}
          </Table>
        </Card>
      ) : (
        <EmptyState
          icon={<Users className="h-6 w-6" />}
          title={q || roleFilter || sp.status ? "No one matches" : "Add your first employee"}
          body={q || roleFilter || sp.status ? "Try a different search or filter." : "Employees can book travel within your policy. Add them one by one or import a list."}
        />
      )}

      {(sp.new || editing) && (
        <Drawer title={editing ? `Edit ${editing.name}` : "Add employee"} sub={editing ? editing.email : "They'll be able to book travel on your company account."} closeHref="/corporate/employees">
          <EmployeeForm byEmail={emailEnabled()}
            key={editing?.id ?? "new"}
            employee={editing ? { id: editing.id, name: editing.name, email: editing.email, phone: editing.phone, role: editing.role, approverId: editing.approverId, department: editing.department, costCenter: editing.costCenter, employeeCode: editing.employeeCode } : {}}
            approvers={approvers}
            departments={departments}
            isSelf={editing?.id === admin.id}
          />
        </Drawer>
      )}
      {sp.import && !sp.new && !editing && (
        <Drawer title="Bulk import employees" sub="Paste a list from a spreadsheet. Every line is checked; we'll tell you what was skipped and why." closeHref="/corporate/employees">
          <BulkImportForm approvers={approvers} />
        </Drawer>
      )}
    </div>
  );
}
