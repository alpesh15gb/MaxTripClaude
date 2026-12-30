import { gatewayName } from "@/lib/payments/names";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileText } from "lucide-react";
import { getBooking } from "@/lib/booking/service";
import { canAccessBooking } from "@/app/actions/booking";
import type { CheckoutInput, Itinerary } from "@/lib/booking/types";
import { LogoImage } from "@/components/logo";
import { PrintButton } from "@/components/booking/print-button";
import { amountInWords } from "@/components/booking/amount-in-words";
import { EmptyState, LinkButton } from "@/components/ui";
import { fmtDate, money2, round2, safeJson } from "@/lib/format";
import { BRAND } from "@/lib/brand";
import { getSettings } from "@/lib/pricing";
import { legalFrom } from "@/lib/legal/seller";

export const metadata: Metadata = { title: "Tax invoice", robots: { index: false } };

// Seller details come from Max Travel's public listing (see src/lib/brand.ts). GSTIN, PAN and the
// registered legal name are entered in admin Settings > Company and legal details (or extra.env); until
// then this is issued as a plain invoice rather than a GST tax invoice.
function sellerFrom(settings: Record<string, string>) {
  const l = legalFrom(settings);
  return {
    name: l.legalName || BRAND.name,
    tradeName: BRAND.name,
    gstin: l.gstin || undefined,
    pan: l.pan || undefined,
    cin: l.cin || undefined,
    address: [...BRAND.address],
    state: BRAND.state,
    stateCode: l.gstin?.slice(0, 2) || BRAND.stateCode,
  };
}

const STATE_BY_CODE: Record<string, string> = {
  "01": "Jammu & Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana", "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh",
  "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland", "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal",
  "20": "Jharkhand", "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra & Nagar Haveli and Daman & Diu", "27": "Maharashtra", "29": "Karnataka",
  "30": "Goa", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
};
const SAC: Record<string, { code: string; desc: string }> = {
  FLIGHT: { code: "998552", desc: "Reservation services for air transportation" },
  HOTEL: { code: "998553", desc: "Reservation services for accommodation" },
  CAB: { code: "998552", desc: "Reservation services for road transportation" },
  INSURANCE: { code: "997161", desc: "Insurance facilitation services" },
};
const COMPONENT: Record<string, string> = { FLIGHT: "Air fare incl. airline taxes", HOTEL: "Hotel accommodation charges", CAB: "Cab fare", INSURANCE: "Insurance premium" };

export default async function InvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const b = await getBooking(id);
  if (!b || !(await canAccessBooking(b))) notFound();
  const settings = await getSettings();
  const SELLER = sellerFrom(settings);
  const supportPhone = settings["brand.supportPhone"];
  const supportEmail = settings["brand.supportEmail"];
  if (!b.invoiceNo) {
    return (
      <div className="container-page py-16">
        <EmptyState icon={<FileText className="h-6 w-6" />} title="Invoice not available yet" body="Your invoice is generated as soon as the booking is confirmed." action={<LinkButton href={`/booking/${b.id}`} variant="secondary">Back to booking</LinkButton>} />
      </div>
    );
  }
  const it = safeJson<Itinerary | null>(b.itinerary, null);
  const gst = safeJson<{ gst?: CheckoutInput["gst"] }>(b.gstDetails, {}).gst ?? null;
  const company = b.channel === "CORPORATE" ? b.company : null;
  const billTo = gst?.number
    ? { name: gst.name, gstin: gst.number.toUpperCase(), lines: [gst.address].filter(Boolean), email: gst.email, phone: gst.phone }
    : company
      ? { name: company.legalName ?? company.name, gstin: company.gstin ?? undefined, lines: [company.address, [company.city, company.state].filter(Boolean).join(", ")].filter(Boolean) as string[], email: company.contactEmail, phone: company.contactPhone ?? undefined }
      : { name: b.contactName ?? "Customer", gstin: undefined, lines: [] as string[], email: b.contactEmail ?? undefined, phone: b.contactPhone ? `+91 ${b.contactPhone}` : undefined };
  const posCode = billTo.gstin?.slice(0, 2) ?? SELLER.stateCode;
  const posState = STATE_BY_CODE[posCode] ?? SELLER.state;
  const intra = posCode === SELLER.stateCode;

  // One travel amount: the supplier's fare is not shown to customers. The taxable value and GST stay, because
  // a tax invoice has to state them.
  const component = round2(b.supplierFare + b.markup + b.addonsTotal);
  const taxable = round2(b.markup + b.convenienceFee);
  const gstAmt = round2(b.gstOnFee);
  const half = round2(gstAmt / 2);
  // The rate this booking was charged at, which may not be the one in settings today.
  const rate = taxable > 0 ? Math.round((gstAmt / taxable) * 200) / 2 : 0;
  const cover = b.insuranceTotal > 0 ? safeJson<{ plan: { name: string }; status: string; refunded?: number } | null>(b.insurance, null) : null;
  const sum = round2(component + b.insuranceTotal + b.convenienceFee + gstAmt - b.discount);
  const roundOff = round2(b.total - sum);
  const paidPayment = b.payments.find((p) => p.status === "SUCCESS") ?? b.payments.find((p) => p.status === "REFUNDED" && p.captured == null);
  // Not updatedAt: a refund months later would change the date on an invoice already filed.
  const invoiceDate = paidPayment?.createdAt ?? b.createdAt;
  const sac = SAC[b.product] ?? SAC.FLIGHT;
  const travellers = safeJson<{ firstName: string; lastName: string; title: string }[]>(b.travellers, []);
  const travelLine =
    it?.kind === "FLIGHT"
      ? `${b.title} · ${fmtDate(it.search.date, { day: "numeric", month: "short", year: "numeric" })}${b.pnr ? ` · PNR ${b.pnr}` : ""}`
      : `${b.title}${b.subtitle ? ` · ${b.subtitle}` : ""}${b.pnr ? ` · Conf. ${b.pnr}` : ""}`;

  return (
    <div className="bg-ink-100/60 py-6 sm:py-10">
      <style>{`
        @media print {
          @page { size: A4; margin: 12mm; }
          html, body { background: #fff !important; }
          header, footer, nav { display: none !important; }
          body * { visibility: hidden !important; }
          #invoice, #invoice * { visibility: visible !important; }
          #invoice { position: absolute; left: 0; top: 0; width: 100%; margin: 0; box-shadow: none !important; border: 0 !important; border-radius: 0 !important; padding: 0 !important; }
          .no-print { display: none !important; }
        }
      `}</style>
      <div className="mx-auto max-w-[860px] px-4">
        <div className="no-print mb-4 flex items-center justify-between gap-3">
          <Link href={`/booking/${b.id}`} className="inline-flex h-11 items-center gap-1.5 text-sm font-semibold text-ink-600 hover:text-brand-700">
            <ArrowLeft className="h-4 w-4" /> Back to booking
          </Link>
          <PrintButton />
        </div>

        <article id="invoice" className="rounded-2xl border border-ink-200 bg-white p-6 text-[13px] leading-relaxed text-ink-800 shadow-soft sm:p-10">
          {/* Header */}
          <div className="flex flex-col justify-between gap-6 border-b-2 border-ink-900 pb-6 sm:flex-row">
            <div>
              <LogoImage tagline className="mb-3 h-11" />
              <div>
                <p className="text-lg font-extrabold text-ink-900">{SELLER.name}</p>
                {SELLER.name !== SELLER.tradeName && <p className="text-ink-600">Trading as {SELLER.tradeName}</p>}
                {SELLER.address.map((l) => (
                  <p key={l} className="text-ink-600">
                    {l}
                  </p>
                ))}
                {SELLER.gstin && (
                  <p className="text-ink-600">
                    GSTIN <span className="font-mono font-semibold text-ink-900">{SELLER.gstin}</span>
                    {SELLER.pan && <> · PAN {SELLER.pan}</>}
                  </p>
                )}
                {SELLER.cin && <p className="text-ink-600">CIN <span className="font-mono">{SELLER.cin}</span></p>}
                <p className="text-ink-600">
                  {supportPhone} · {supportEmail}
                </p>
              </div>
            </div>
            <div className="sm:text-right">
              <p className="text-2xl font-extrabold tracking-tight text-ink-900">{SELLER.gstin ? "TAX INVOICE" : "INVOICE"}</p>
              <p className="text-xs font-semibold uppercase tracking-wider text-ink-500">Original for recipient</p>
              <dl className="mt-3 grid grid-cols-[auto_auto] gap-x-4 gap-y-0.5 sm:justify-end">
                <dt className="text-ink-500">Invoice no.</dt>
                <dd className="font-mono font-semibold text-ink-900">{b.invoiceNo}</dd>
                <dt className="text-ink-500">Invoice date</dt>
                <dd className="font-semibold text-ink-900">{fmtDate(invoiceDate, { day: "2-digit", month: "short", year: "numeric" })}</dd>
                <dt className="text-ink-500">Booking ref</dt>
                <dd className="font-mono font-semibold text-ink-900">{b.ref}</dd>
              </dl>
            </div>
          </div>

          {/* Parties */}
          <section className="grid gap-6 border-b border-ink-200 py-6 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-500">Bill to</p>
              <p className="mt-1 text-base font-bold text-ink-900">{billTo.name}</p>
              {billTo.lines.map((l) => (
                <p key={l} className="text-ink-600">
                  {l}
                </p>
              ))}
              {billTo.gstin && (
                <p className="text-ink-600">
                  GSTIN <span className="font-mono font-semibold text-ink-900">{billTo.gstin}</span>
                </p>
              )}
              {billTo.email && <p className="text-ink-600">{billTo.email}</p>}
              {billTo.phone && <p className="text-ink-600">{billTo.phone}</p>}
            </div>
            <div className="sm:text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-500">Place of supply</p>
              <p className="mt-1 font-semibold text-ink-900">
                {posState} ({posCode})
              </p>
              <p className="mt-3 text-[11px] font-bold uppercase tracking-wider text-ink-500">Traveller{travellers.length > 1 ? "s" : ""}</p>
              <p className="text-ink-700">{travellers.map((t) => `${t.title} ${t.firstName} ${t.lastName}`).join(", ") || b.contactName}</p>
            </div>
          </section>

          {/* Lines */}
          <section className="py-6">
            <p className="mb-3 text-ink-600">
              <span className="font-semibold text-ink-900">Service:</span> {travelLine}
            </p>
            <div className="relative overflow-x-auto">
              <table className="w-full min-w-[560px] border-collapse">
                <thead>
                  <tr className="border-y border-ink-300 bg-ink-50 text-left text-[11px] font-bold uppercase tracking-wider text-ink-500">
                    <th className="px-3 py-2">#</th>
                    <th className="px-3 py-2">Description</th>
                    <th className="px-3 py-2">SAC</th>
                    <th className="px-3 py-2 text-right">Taxable value</th>
                    <th className="px-3 py-2 text-right">Amount (₹)</th>
                  </tr>
                </thead>
                <tbody className="align-top">
                  <tr className="border-b border-ink-100">
                    <td className="px-3 py-3">1</td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-ink-900">{COMPONENT[b.product] ?? "Travel component"}</p>
                      <p className="text-xs text-ink-500">Includes the amount collected for the service provider and our service charge. GST below is charged only on our service charge and convenience fee.</p>
                    </td>
                    <td className="px-3 py-3 text-ink-500">—</td>
                    <td className="px-3 py-3 text-right tabular text-ink-500">—</td>
                    <td className="px-3 py-3 text-right font-semibold tabular">{money2(component)}</td>
                  </tr>
                  {cover && (
                    <tr className="border-b border-ink-100">
                      <td className="px-3 py-3">1a</td>
                      <td className="px-3 py-3">
                        <p className="font-semibold text-ink-900">Travel insurance premium · {cover.plan.name}</p>
                        <p className="text-xs text-ink-500">
                          Collected on behalf of the insurer through TripSafe; the insurer&apos;s GST is included and invoiced on the policy.
                          {cover.status === "FAILED" ? ` Policy not issued; refund of ₹${(cover.refunded ?? 0).toLocaleString("en-IN")}.` : ""}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-ink-500">—</td>
                      <td className="px-3 py-3 text-right tabular text-ink-500">—</td>
                      <td className="px-3 py-3 text-right font-semibold tabular">{money2(b.insuranceTotal)}</td>
                    </tr>
                  )}
                  <tr className="border-b border-ink-100">
                    <td className="px-3 py-3">2</td>
                    <td className="px-3 py-3">
                      <p className="font-semibold text-ink-900">Convenience fee</p>
                      <p className="text-xs text-ink-500">{sac.desc}</p>
                    </td>
                    <td className="px-3 py-3 font-mono">{sac.code}</td>
                    <td className="px-3 py-3 text-right tabular text-ink-500">—</td>
                    <td className="px-3 py-3 text-right font-semibold tabular">{money2(b.convenienceFee)}</td>
                  </tr>
                  {intra ? (
                    <>
                      <TaxRow label={`CGST @ ${rate / 2}%`} on={taxable} amount={half} />
                      <TaxRow label={`SGST @ ${rate / 2}%`} on={taxable} amount={round2(gstAmt - half)} />
                    </>
                  ) : (
                    <TaxRow label={`IGST @ ${rate}%`} on={taxable} amount={gstAmt} />
                  )}
                  {b.discount > 0 && (
                    <tr className="border-b border-ink-100">
                      <td className="px-3 py-2" />
                      <td className="px-3 py-2 text-ink-700" colSpan={3}>
                        Less: promotional discount{b.promoCode ? ` (${b.promoCode})` : ""}
                      </td>
                      <td className="px-3 py-2 text-right font-semibold tabular text-emerald-700">− {money2(b.discount)}</td>
                    </tr>
                  )}
                  {Math.abs(roundOff) >= 0.01 && (
                    <tr className="border-b border-ink-100">
                      <td className="px-3 py-2" />
                      <td className="px-3 py-2 text-ink-500" colSpan={3}>
                        Round off
                      </td>
                      <td className="px-3 py-2 text-right tabular text-ink-500">
                        {roundOff > 0 ? "" : "− "}
                        {money2(Math.abs(roundOff))}
                      </td>
                    </tr>
                  )}
                </tbody>
                <tfoot>
                  <tr className="border-y-2 border-ink-900">
                    <td className="px-3 py-3" />
                    <td className="px-3 py-3 text-base font-extrabold text-ink-900" colSpan={3}>
                      Total amount
                    </td>
                    <td className="px-3 py-3 text-right text-base font-extrabold tabular text-ink-900">{money2(b.total)}</td>
                  </tr>
                </tfoot>
              </table>
            </div>
            <p className="mt-3 text-ink-700">
              <span className="font-semibold text-ink-900">Amount in words:</span> {amountInWords(b.total)}
            </p>
          </section>

          {/* Tax summary + payment */}
          <section className="grid gap-6 border-t border-ink-200 pt-6 sm:grid-cols-2">
            <div>
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-500">Tax summary</p>
              <dl className="mt-2 grid grid-cols-2 gap-y-1">
                <dt className="text-ink-600">Taxable value</dt>
                <dd className="text-right tabular">{money2(taxable)}</dd>
                {intra ? (
                  <>
                    <dt className="text-ink-600">CGST ({rate / 2}%)</dt>
                    <dd className="text-right tabular">{money2(half)}</dd>
                    <dt className="text-ink-600">SGST ({rate / 2}%)</dt>
                    <dd className="text-right tabular">{money2(round2(gstAmt - half))}</dd>
                  </>
                ) : (
                  <>
                    <dt className="text-ink-600">IGST ({rate}%)</dt>
                    <dd className="text-right tabular">{money2(gstAmt)}</dd>
                  </>
                )}
                <dt className="font-semibold text-ink-900">Total tax</dt>
                <dd className="text-right font-semibold tabular">{money2(gstAmt)}</dd>
              </dl>
            </div>
            <div className="sm:text-right">
              <p className="text-[11px] font-bold uppercase tracking-wider text-ink-500">Payment</p>
              {paidPayment ? (
                <>
                  <p className="mt-2 font-semibold text-ink-900">
                    {paidPayment.provider === "WALLET" ? "Company wallet" : paidPayment.provider === "CREDIT" ? "Company credit line" : `${({ CARD: "Card", UPI: "UPI", NETBANKING: "Net banking" } as Record<string, string>)[paidPayment.method ?? ""] ?? "Online payment"} via ${gatewayName(paidPayment.provider)}`}
                  </p>
                  <p className="text-ink-600">Txn {paidPayment.merchantTxnId}</p>
                  <p className="text-ink-600">{paidPayment.status === "REFUNDED" ? "Refunded" : "Paid in full"}</p>
                </>
              ) : (
                <p className="mt-2 text-ink-600">—</p>
              )}
            </div>
          </section>

          <div className="mt-8 border-t border-dashed border-ink-200 pt-4 text-[11px] text-ink-500">
            <p>Whether tax is payable on reverse charge: No. GST on the travel component is charged by the airline / hotel / partner on their own invoice where applicable.</p>
            <p className="mt-1">This is a computer-generated invoice and does not require a signature. For queries call {supportPhone} or write to {supportEmail} quoting {b.invoiceNo}.</p>
          </div>
        </article>
      </div>
    </div>
  );
}

function TaxRow({ label, on, amount }: { label: string; on: number; amount: number }) {
  return (
    <tr className="border-b border-ink-100">
      <td className="px-3 py-2" />
      <td className="px-3 py-2 text-ink-700">{label}</td>
      <td className="px-3 py-2" />
      <td className="px-3 py-2 text-right tabular text-ink-500">{money2(on)}</td>
      <td className="px-3 py-2 text-right font-semibold tabular">{money2(amount)}</td>
    </tr>
  );
}
