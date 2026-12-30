import { OFFER } from "@/lib/site/offer";
import { gstRateFrom } from "@/lib/pricing";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import { ContactBlock, LegalPage } from "@/components/legal/legal-page";
import { sellerDetails } from "@/lib/legal/seller";

export const metadata: Metadata = pageMetadata({ title: "Pricing and fees", description: "How Max Travel's prices work: booking fees, GST and cancellation charges, in full.", path: "/fees" });

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export default async function FeesPage() {
  const s = await sellerDetails();
  const set = s.settings;
  const gst = gstRateFrom(set["gst.rate"]);
  const fee = (k: string) => Number(set[k]) || 0;
  const rows: [string, number][] = [
    ["Flights", fee("fee.FLIGHT")],
    ["Hotels", fee("fee.HOTEL")],
    ["Cabs", fee("fee.CAB")],
    ...(OFFER.insurance ? [["Travel insurance", fee("fee.INSURANCE")] as [string, number]] : []),
  ];
  const cancel = fee("fee.cancellation");
  return (
    <LegalPage
      path="/fees"
      title="Pricing and fees"
      intro={<p>Prices for flights, hotels and cabs change with demand, so you see the live price when you search. That price is in Indian rupees and includes taxes and our service charge. The only extra we add is the booking fee below, shown with the results and again before you pay. {OFFER.visa ? "Tour packages and visa help" : "Tour packages"} are quoted by our desk before you commit to anything.</p>}
      sections={[
        {
          title: "Booking fee",
          body: (
            <>
              <p>One fee per booking, whatever the number of travellers, plus GST at {gst}%:</p>
              <div className="overflow-hidden rounded-xl border border-ink-100">
                <table className="w-full text-sm">
                  <thead className="bg-ink-50 text-left text-ink-500">
                    <tr><th className="px-4 py-2 font-semibold">Booking</th><th className="px-4 py-2 font-semibold">Fee</th><th className="px-4 py-2 font-semibold">With GST</th></tr>
                  </thead>
                  <tbody>
                    {rows.map(([label, f]) => (
                      <tr key={label} className="border-t border-ink-100">
                        <td className="px-4 py-2 font-medium text-ink-800">{label}</td>
                        <td className="px-4 py-2">{f > 0 ? inr(f) : "None"}</td>
                        <td className="px-4 py-2">{f > 0 ? inr(Math.round(f * (1 + gst / 100))) : "None"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p>Business accounts may have different fees, shown at checkout.</p>
            </>
          ),
        },
        {
          title: "Payment charges",
          body: <p>We don&apos;t add a charge for paying by card, UPI, net banking or wallet.</p>,
        },
        {
          title: "Cancellation charges",
          body: (
            <ul>
              <li>The airline, hotel or operator&apos;s own charge, as shown in its rules.</li>
              <li>{cancel > 0 ? `Our cancellation charge of ${inr(cancel)} per booking, plus GST.` : "We don't add a cancellation charge of our own."}</li>
              <li>The booking fee is not refunded when you cancel.</li>
            </ul>
          ),
        },
        {
          title: "Extras you choose",
          body: <p>{OFFER.insurance ? "Seats, meals, extra baggage and travel insurance are optional. Their prices come from the airline or insurer" : "Seats, meals and extra baggage are optional. Their prices come from the airline"} and are shown before you add them.</p>,
        },
        {
          title: "Invoices",
          body: (
            <>
              <p>We email an invoice with every booking. Business customers can add their GSTIN at checkout.</p>
              <ContactBlock s={s} />
            </>
          ),
        },
      ]}
    />
  );
}
