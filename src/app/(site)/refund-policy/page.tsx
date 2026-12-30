import { OFFER, SELF_CANCEL } from "@/lib/site/offer";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import Link from "next/link";
import { ContactBlock, GrievanceBlock, LegalPage } from "@/components/legal/legal-page";
import { sellerDetails } from "@/lib/legal/seller";

export const metadata: Metadata = pageMetadata({ title: "Cancellation and refunds", description: "How to cancel a Max Travel booking, what you get back and how long refunds take.", path: "/refund-policy" });

const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

export default async function RefundPolicyPage() {
  const s = await sellerDetails();
  const ourFee = Number(s.settings["fee.cancellation"]) || 0;
  return (
    <LegalPage
      path="/refund-policy"
      title="Cancellation and refunds"
      intro={
        <p>
          This policy explains how to cancel, what you get back and when. In short: you get back what the airline, hotel or operator returns to us, minus our booking fee
          {ourFee > 0 ? ` and our ${inr(ourFee)} cancellation charge` : ""}. {SELF_CANCEL ? "We show you" : "We tell you"} the amount before you confirm a cancellation.
        </p>
      }
      sections={[
        {
          title: "How to cancel",
          body: (
            <ul>
              {SELF_CANCEL && <li>Open <Link href="/trips">My trips</Link>, choose the booking and tap Cancel. You&apos;ll see the charges and your refund before you confirm.</li>}
              <li>{SELF_CANCEL ? "Or call" : "Call"} us on {s.phone} ({s.hours}) or email <a href={`mailto:${s.email}`}>{s.email}</a> with your booking reference.{!SELF_CANCEL && " We'll tell you the charges and your refund, and cancel once you agree."}</li>
              <li>Cancel flights at least 4 hours before departure (or the airline&apos;s own cut-off, if earlier). After that, airlines usually treat it as a no-show.</li>
            </ul>
          ),
        },
        {
          title: "What you get back",
          body: (
            <>
              <p>Your refund is the amount you paid, minus:</p>
              <ul>
                <li><strong>The service provider&apos;s charges:</strong> the airline&apos;s cancellation fee under your fare rules, the hotel&apos;s penalty under its cancellation policy, or the cab operator&apos;s charge.</li>
                <li><strong>Our booking fee and the GST on it,</strong> which pay for making the booking and are not refundable.</li>
                {OFFER.insurance && <li><strong>Travel insurance premium,</strong> once the policy has been issued, unless the insurer allows it to be cancelled.</li>}
                {ourFee > 0 ? <li><strong>Our cancellation charge</strong> of {inr(ourFee)} per booking, plus GST.</li> : <li>We do not add a cancellation charge of our own.</li>}
              </ul>
              <p>Non-refundable rooms return nothing. On a non-refundable flight you still get back the statutory taxes and airport fees (UDF, ADF and PSF), and the same applies if you didn&apos;t travel.</p>
            </>
          ),
        },
        {
          title: "Flights",
          body: (
            <ul>
              <li>The airline sets the cancellation fee, which depends on the fare type and how close to departure you cancel. We show the fare rules before you pay.</li>
              <li>The figure we give you when you cancel is the airline&apos;s quote. The final refund follows the amount the airline settles, which is usually the same.</li>
              <li><strong>If the airline cancels your flight</strong> or changes it by a lot, you can take the airline&apos;s alternative or a full refund of the fare.</li>
              <li><strong>Within 48 hours of booking,</strong> India&apos;s aviation rules ask airlines to let you cancel or change without their charge, with exceptions for flights that leave soon. Call us in that time and we will ask the airline. Our booking fee still applies.</li>
              <li>The airline can&apos;t charge more than the basic fare plus fuel surcharge for cancelling.</li>
              <li>For partial cancellations, such as one traveller out of three, the airline&apos;s fee applies to the travellers you cancel.</li>
            </ul>
          ),
        },
        {
          title: "Hotels",
          body: (
            <ul>
              <li>Each room shows its cancellation policy before you book, such as free cancellation until a date, then a penalty.</li>
              <li>Cancelling inside the penalty period, or not arriving, costs what the policy says, up to the full amount.</li>
              <li>Changing dates or guests usually means cancelling and booking again at the new price.</li>
            </ul>
          ),
        },
        {
          title: "Cabs",
          body: <p>Cancellation charges depend on how close to pick-up you cancel and are shown before you book and when you cancel.</p>,
        },
        {
          title: "Date and name changes",
          body: <p>Ask for a date change from My trips or by calling us. We get the airline&apos;s change fee and fare difference and confirm them with you before making any change. Most airlines allow only small spelling corrections to names, not a change of traveller.</p>,
        },
        {
          title: "When you get the money",
          body: (
            <ul>
              <li>We start your refund as soon as the service provider confirms the cancellation. For most bookings that is the same day. India&apos;s aviation rules give airlines up to 14 working days for tickets bought through an agent.</li>
              <li>Refunds go back the way you paid. Banks usually show them within 5 to 7 working days of us starting the refund, so a flight refund should reach you within about 21 working days of cancelling, and usually much sooner. UPI and wallet refunds are often faster.</li>
              <li>If a payment went through but your booking couldn&apos;t be confirmed, we refund the full amount.</li>
              <li>We email you when a refund starts, with the amount.</li>
            </ul>
          ),
        },
        {
          title: "Questions about a refund",
          body: (
            <>
              <p>If a refund hasn&apos;t reached you 10 working days after we email that it has started, write to us with your booking reference and we will send you the bank reference to trace it.</p>
              <ContactBlock s={s} />
              <p>Still not settled? Write to our grievance officer:</p>
              <GrievanceBlock s={s} />
            </>
          ),
        },
      ]}
    />
  );
}
