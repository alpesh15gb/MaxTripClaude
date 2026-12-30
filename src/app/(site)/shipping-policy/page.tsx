import { OFFER } from "@/lib/site/offer";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import Link from "next/link";
import { ContactBlock, LegalPage } from "@/components/legal/legal-page";
import { sellerDetails } from "@/lib/legal/seller";

export const metadata: Metadata = pageMetadata({ title: "Ticket delivery", description: `How and when Max Travel delivers ${OFFER.insurance ? "e-tickets, hotel vouchers and insurance policies" : "e-tickets and hotel vouchers"}.`, path: "/shipping-policy" });

export default async function ShippingPolicyPage() {
  const s = await sellerDetails();
  return (
    <LegalPage
      path="/shipping-policy"
      title="Ticket delivery"
      intro={<p>We don&apos;t ship anything physical. Everything you book is delivered electronically, to your email and to <Link href="/trips" className="font-semibold text-brand-700">My trips</Link>.</p>}
      sections={[
        {
          title: "What you receive",
          body: (
            <ul>
              <li><strong>Flights:</strong> an e-ticket with the airline&apos;s booking reference (PNR) for each traveller.</li>
              <li><strong>Hotels:</strong> a voucher with the hotel&apos;s confirmation number.</li>
              <li><strong>Cabs:</strong> a booking confirmation; driver details follow before pick-up.</li>
              {OFFER.insurance && <li><strong>Travel insurance:</strong> the insurer&apos;s policy document.</li>}
              <li>A tax invoice for what you paid us.</li>
            </ul>
          ),
        },
        {
          title: "When you receive it",
          body: (
            <ul>
              <li>Usually within a few minutes of payment, on screen and by email.</li>
              <li>Sometimes an airline or hotel takes longer to confirm. We show the booking as being confirmed and email you when it is, normally within 2 hours. If it can&apos;t be confirmed, we refund you in full.</li>
              {OFFER.insurance && <li>Insurance policies can take up to 24 hours to arrive from the insurer.</li>}
            </ul>
          ),
        },
        {
          title: "If it hasn't arrived",
          body: (
            <>
              <p>Check your spam folder and My trips first. If it still isn&apos;t there, contact us and we&apos;ll resend it.</p>
              <ContactBlock s={s} />
            </>
          ),
        },
      ]}
    />
  );
}
