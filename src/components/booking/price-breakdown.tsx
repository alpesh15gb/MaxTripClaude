import type { Booking } from "@prisma/client";
import type { Itinerary, SelectedAddon } from "@/lib/booking/types";
import { cn, money } from "@/lib/format";

export function PriceBreakdown({ b, it, addons, paid }: { b: Booking; it: Itinerary; addons: SelectedAddon[]; paid: boolean }) {
  const base = it.kind === "FLIGHT" ? "Base fare & taxes" : it.kind === "HOTEL" ? `Room charges & taxes (${it.nights} night${it.nights > 1 ? "s" : ""})` : it.kind === "CAB" ? "Cab fare" : "Premium incl. GST";
  return (
    <dl className="space-y-2.5 text-sm">
      <Row label={base} value={money(b.supplierFare + b.markup)} />
      {addons.map((a, i) => (
        <Row key={i} label={`${a.label} · traveller ${a.traveller + 1}`} value={money(a.amount)} sub />
      ))}
      <Row label="Convenience fee" value={money(b.convenienceFee)} />
      <Row label="GST on fees" value={money(b.gstOnFee)} />
      {b.discount > 0 && <Row label={`Promo discount${b.promoCode ? ` (${b.promoCode})` : ""}`} value={`− ${money(b.discount)}`} good />}
      <div className="flex items-baseline justify-between border-t border-dashed border-ink-200 pt-3">
        <dt className="font-bold text-ink-900">{paid ? "Total paid" : "Total"}</dt>
        <dd className="text-xl font-extrabold text-ink-900 tabular">{money(b.total)}</dd>
      </div>
    </dl>
  );
}

function Row({ label, value, good, sub }: { label: string; value: string; good?: boolean; sub?: boolean }) {
  return (
    <div className={cn("flex items-baseline justify-between gap-3", sub && "pl-3 text-xs")}>
      <dt className="text-ink-600">{label}</dt>
      <dd className={cn("font-semibold tabular", good ? "text-emerald-600" : "text-ink-900")}>{value}</dd>
    </div>
  );
}
