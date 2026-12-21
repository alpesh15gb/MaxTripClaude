import { requireAdmin } from "@/lib/auth";
import { CircleAlert, ShieldCheck } from "lucide-react";
import { loadRateCard } from "@/lib/providers/tripsafe";
import { INSURER, PRODUCT } from "@/lib/providers/tripsafe/plans";
import { supplierMode } from "@/lib/providers";
import { RateCardForm } from "@/components/admin/rate-card-form";
import { PageHeader, Panel } from "@/components/admin/ui";
import { Alert, Badge } from "@/components/ui";

export const metadata = { title: "Insurance rates" };
export const dynamic = "force-dynamic";

export default async function InsuranceRatesPage() {
  await requireAdmin();
  const card = await loadRateCard();
  const live = supplierMode() === "TRIPJACK";
  const updated = card.updatedAt ? new Date(card.updatedAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) : null;

  return (
    <div className="animate-fade-up">
      <PageHeader title="Insurance rates" sub={`${PRODUCT}, insured by ${INSURER}. Net price per traveller, in rupees.`} />

      <div className="mb-5 space-y-3">
        {!card.confirmed && (
          <Alert tone="warning" title={live ? "Insurance is hidden from customers" : "These are sandbox prices"}>
            TripJack hasn&apos;t shared TripSafe prices through its API, so enter the rates from TripJack&apos;s rate card here and tick the box to confirm them.
            {live ? " Until then, customers see a short note that prices are being updated." : " In sandbox mode the site uses these placeholder prices so you can test the flow."}
          </Alert>
        )}
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-600">
          <Badge tone={card.confirmed ? "positive" : "attention"} dot>
            {card.confirmed ? "Confirmed rates" : "Not confirmed"}
          </Badge>
          {updated && <span>Last saved {updated}</span>}
        </div>
      </div>

      <Panel title="Rate card" sub="One price per plan for each trip length. The customer pays this plus your insurance margin.">
        <RateCardForm card={card} />
      </Panel>

      <Panel title="How policies are issued" className="mt-5">
        <ul className="space-y-2 text-sm text-ink-700">
          <li className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> In sandbox mode, a test TripSafe ID is issued as soon as the customer pays.</li>
          <li className="flex items-start gap-2"><ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-600" /> In live mode, the booking is paid and shows as being issued. Issue the policy on TripJack, then open the booking and use Mark as issued with the TripSafe ID. The customer is emailed straight away.</li>
          <li className="flex items-start gap-2"><CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" /> TripSafe covers international trips only. Travellers need a passport and date of birth at checkout.</li>
        </ul>
      </Panel>
    </div>
  );
}
