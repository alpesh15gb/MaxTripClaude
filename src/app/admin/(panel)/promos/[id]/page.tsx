import { requireAdmin } from "@/lib/auth";
import { notFound } from "next/navigation";
import { Trash2 } from "lucide-react";
import { db } from "@/lib/db";
import { money, toDay } from "@/lib/format";
import { deletePromoAction } from "@/lib/admin/actions/promos";
import { ConfirmAction } from "@/components/admin/client";
import { PageHeader } from "@/components/admin/ui";
import { PromoForm } from "@/components/admin/promo-form";
import { adminHref } from "@/lib/admin/path";

export const metadata = { title: "Edit promo code" };

export default async function EditPromo({ params }: { params: Promise<{ id: string }> }) {
  await requireAdmin();
  const { id } = await params;
  const p = await db.promoCode.findUnique({ where: { id } });
  if (!p) notFound();
  const [orders, discount] = await Promise.all([
    db.booking.count({ where: { promoCode: p.code, status: "CONFIRMED" } }),
    db.booking.aggregate({ where: { promoCode: p.code, status: "CONFIRMED" }, _sum: { discount: true, total: true } }),
  ]);
  return (
    <div className="animate-fade-up">
      <PageHeader
        back={{ href: adminHref("/admin/promos"), label: "Promo codes" }}
        title={<span className="font-mono tracking-wider">{p.code}</span>}
        sub={`${p.usedCount.toLocaleString("en-IN")} redemptions all-time · ${orders} confirmed bookings in this system worth ${money(discount._sum.total ?? 0)} (${money(discount._sum.discount ?? 0)} given as discount)`}
        actions={
          <ConfirmAction
            action={deletePromoAction}
            fields={{ id: p.id, back: "1" }}
            tone="danger"
            className="border-rose-200 text-rose-600 hover:border-rose-300 hover:bg-rose-50"
            title={`Delete ${p.code}?`}
            body="Customers won't be able to use it any more. Past bookings keep their discount."
            confirmLabel="Delete code"
          >
            <Trash2 className="h-4 w-4" /> Delete
          </ConfirmAction>
        }
      />
      <PromoForm
        initial={{
          id: p.id,
          code: p.code,
          title: p.title,
          description: p.description ?? "",
          discountType: p.discountType === "FLAT" ? "FLAT" : "PERCENT",
          value: String(p.value),
          maxDiscount: p.maxDiscount != null ? String(p.maxDiscount) : "",
          minOrder: p.minOrder ? String(p.minOrder) : "",
          products: p.products.split(",").filter(Boolean),
          channel: p.channel,
          validFrom: toDay(p.validFrom),
          validTo: p.validTo ? toDay(p.validTo) : "",
          usageLimit: p.usageLimit != null ? String(p.usageLimit) : "",
          perUserLimit: String(p.perUserLimit),
          firstBookingOnly: p.firstBookingOnly,
          showOnSite: p.showOnSite,
          active: p.active,
        }}
      />
    </div>
  );
}
