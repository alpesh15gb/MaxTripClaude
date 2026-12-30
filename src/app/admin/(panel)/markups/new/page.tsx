import { requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader } from "@/components/admin/ui";
import { RuleForm } from "@/components/admin/markup-forms";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "New markup rule" };

export default async function NewRule({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
  const companies = await db.company.findMany({ select: { id: true, name: true }, orderBy: { name: "asc" } });
  const product = ["FLIGHT", "HOTEL", "CAB", "INSURANCE"].includes(sp.product ?? "") ? sp.product! : "FLIGHT";
  return (
    <div className="animate-fade-up">
      <PageHeader back={{ href: adminHref(`/admin/markups?product=${product}`), label: "Margins & markups" }} title="New markup rule" sub="New searches use it as soon as you create it." />
      <RuleForm
        companies={companies}
        initial={{ name: "", product, channel: "ALL", companyId: "", airline: "", origin: "", destination: "", cabin: "", domestic: "ANY", city: "", minStars: "", markupType: "PERCENT", value: "", minAmount: "", maxAmount: "", priority: "0", active: true }}
      />
    </div>
  );
}
