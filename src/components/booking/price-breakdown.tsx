import type { Booking } from "@prisma/client";
import { customerPrice } from "@/lib/booking/customer-price";
import type { Itinerary, SelectedAddon } from "@/lib/booking/types";
import { cn, money, safeJson } from "@/lib/format";

type Cover = { plan: { name: string }; status: string; policies?: string; refunded?: number };

/** One line on what happened to the travel insurance bought with a flight. */
export function coverStatus(c: Cover) {
  if (c.status === "ISSUED") return c.policies ? `Policy ${c.policies}` : "Policy issued";
  if (c.status === "PENDING") return "Policy being issued";
  if (c.status === "FAILED") return `Not issued · refund of ${money(c.refunded ?? 0)}`;
  return "Issued after your ticket is confirmed";
}

export function PriceBreakdown({ b, it, addons, paid }: { b: Booking; it: Itinerary; addons: SelectedAddon[]; paid: boolean }) {
  const base = it.kind === "FLIGHT" ? "Base fare & taxes" : it.kind === "HOTEL" ? `Room charges & taxes (${it.nights} night${it.nights > 1 ? "s" : ""})` : it.kind === "CAB" ? "Cab fare" : "Premium incl. GST";
  const p = customerPrice(b);
  const cover = safeJson<Cover | null>(b.insurance, null);
  return (
    <dl className="space-y-2.5 text-sm">
      <Row label={base} value={money(p.fare)} />
      {addons.map((a, i) => (
        <Row key={i} label={`${a.label} · traveller ${a.traveller + 1}`} value={a.amount ? money(a.amount) : "Free"} sub />
      ))}
      {cover && b.insuranceTotal > 0 && <Row label={`Travel insurance · ${cover.plan.name}`} value={money(b.insuranceTotal)} />}
      {cover && b.insuranceTotal > 0 && <Row label={coverStatus(cover)} value="" sub />}
      <Row label="Convenience fee" value={money(p.convenienceFee)} />
      <Row label="GST on convenience fee" value={money(p.gstOnFee)} />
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
