import { requireAdmin } from "@/lib/auth";
import { toDay } from "@/lib/format";
import { PageHeader } from "@/components/admin/ui";
import { PromoForm } from "@/components/admin/promo-form";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "New promo code" };

export default async function NewPromo() {
  await requireAdmin();
  return (
    <div className="animate-fade-up">
      <PageHeader back={{ href: adminHref("/admin/promos"), label: "Promo codes" }} title="New promo code" sub="Set the discount, where it applies and for how long." />
      <PromoForm
        initial={{
          code: "",
          title: "",
          description: "",
          discountType: "PERCENT",
          value: "",
          maxDiscount: "",
          minOrder: "",
          products: ["FLIGHT", "HOTEL", "CAB", "INSURANCE"],
          channel: "ALL",
          validFrom: toDay(new Date()),
          validTo: "",
          usageLimit: "",
          perUserLimit: "1",
          firstBookingOnly: false,
          showOnSite: true,
          active: true,
        }}
      />
    </div>
  );
}
