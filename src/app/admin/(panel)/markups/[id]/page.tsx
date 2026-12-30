import { requireAdmin } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { money } from "@/lib/format";
import { deleteRuleAction } from "@/lib/admin/actions/markups";
import { ConfirmAction } from "@/components/admin/client";
import { PageHeader } from "@/components/admin/ui";
import { RuleForm } from "@/components/admin/markup-forms";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Edit markup rule" };

export default async function EditRule({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const [r, companies] = await Promise.all([db.markupRule.findUnique({ where: { id } }), db.company.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } })]);
  if (!r) notFound();
  const used = await db.booking.aggregate({ where: { markupRuleId: r.id, status: "CONFIRMED" }, _count: true, _sum: { markup: true } });
  return (
    <div className="animate-fade-up">
      <PageHeader
        back={{ href: adminHref(`/admin/markups?product=${r.product}`), label: "Margins & markups" }}
        title={r.name}
        sub={`Applied to ${used._count} confirmed booking${used._count === 1 ? "" : "s"}, earning ${money(used._sum.markup ?? 0)} in markup`}
        actions={
          <ConfirmAction
            action={deleteRuleAction}
            fields={{ id: r.id, back: "1" }}
            tone="danger"
            className="border-rose-200 text-rose-600 hover:border-rose-300 hover:bg-rose-50"
            title={`Delete “${r.name}”?`}
            body="Future prices will fall back to the next matching rule. Existing bookings are not affected."
            confirmLabel="Delete rule"
          >
            <Trash2 className="h-4 w-4" /> Delete
          </ConfirmAction>
        }
      />
      <RuleForm
        companies={companies}
        initial={{
          id: r.id,
          name: r.name,
          product: r.product,
          channel: r.companyId || r.channel === "CORPORATE" ? "CORPORATE" : r.channel === "B2C" ? "B2C" : "ALL",
          companyId: r.companyId ?? "",
          airline: r.airline ?? "",
          origin: r.origin ?? "",
          destination: r.destination ?? "",
          cabin: r.cabin ?? "",
          domestic: r.domestic == null ? "ANY" : r.domestic ? "DOMESTIC" : "INTERNATIONAL",
          city: r.city ?? "",
          minStars: r.minStars != null ? String(r.minStars) : "",
          markupType: r.markupType === "FLAT" ? "FLAT" : "PERCENT",
          value: String(r.value),
          minAmount: r.minAmount != null ? String(r.minAmount) : "",
          maxAmount: r.maxAmount != null ? String(r.maxAmount) : "",
          priority: String(r.priority),
          active: r.active,
        }}
      />
    </div>
  );
}
