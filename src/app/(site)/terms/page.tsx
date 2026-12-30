import { gatewayName } from "@/lib/payments/names";
import { paymentMode } from "@/lib/payments/real-money";
import { OFFER, SELF_CANCEL } from "@/lib/site/offer";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import Link from "next/link";
import { ContactBlock, GrievanceBlock, LegalPage } from "@/components/legal/legal-page";
import { sellerDetails } from "@/lib/legal/seller";

export const metadata: Metadata = pageMetadata({ title: "Terms of use", description: `The terms for using MaxTravel and booking ${OFFER.insurance ? "flights, hotels, cabs and travel insurance" : "flights, hotels and cabs"} with Max Travel.`, path: "/terms" });

export default async function TermsPage() {
  const s = await sellerDetails();
  return (
    <LegalPage
      path="/terms"
      title="Terms of use"
      intro={
        <>
          <p>
            These terms apply when you use this website or book through it. The website is run by {s.legalName} (&quot;Max Travel&quot;, &quot;we&quot;, &quot;us&quot;), a travel agency at {s.address}.
          </p>
          <p>You agree to these terms when you create an account, send an enquiry or make a booking. Please read them with our <Link href="/refund-policy" className="font-semibold text-brand-700">cancellation and refund policy</Link> and our <Link href="/privacy" className="font-semibold text-brand-700">privacy policy</Link>.</p>
        </>
      }
      sections={[
        {
          title: "What we do",
          body: (
            <>
              <p>We are a travel agent. We book {OFFER.insurance ? "flights, hotels, cabs and travel insurance for you with airlines, hotels, transport operators and insurers" : "flights, hotels and cabs for you with airlines, hotels and transport operators"} (the &quot;service providers&quot;), through our booking partners. {OFFER.insurance ? "The flight, the stay, the ride or the cover" : "The flight, the stay or the ride"} is provided by that service provider, not by us.</p>
              <p>Each service provider has its own conditions, such as an airline&apos;s fare rules{OFFER.insurance ? ", a hotel's check-in and cancellation policy or an insurer's policy wording" : " or a hotel's check-in and cancellation policy"}. They form part of your booking, and we show the key ones before you pay.</p>
            </>
          ),
        },
        {
          title: "Your account",
          body: (
            <ul>
              <li>You must be at least 18 to create an account or make a booking. You can book for children and other travellers.</li>
              <li>Keep your password private. You are responsible for bookings made from your account.</li>
              <li>Tell us straight away at <a href={`mailto:${s.email}`}>{s.email}</a> if you think someone else has used your account.</li>
            </ul>
          ),
        },
        {
          title: "Prices and availability",
          body: (
            <>
              <p>Prices come live from service providers and can change until your booking is confirmed. If the price changes after you start checkout, we show you the new price and you can choose whether to go ahead.</p>
              <p>Prices shown include taxes. Our booking fee and GST on it are shown separately before you pay. See <Link href="/fees">fees and charges</Link>.</p>
              <p>If a price is shown wrongly because of an obvious error, we may cancel the booking and refund you in full.</p>
            </>
          ),
        },
        {
          title: "Payment",
          body: (
            <>
              <p>Payments are taken by {gatewayName(paymentMode())}, a licensed payment aggregator. We never see or store your full card details.</p>
              <p>A booking is confirmed only when we show a confirmation and send you an e-ticket or voucher. If payment is taken but the booking can&apos;t be confirmed, we refund the full amount to the way you paid.</p>
            </>
          ),
        },
        {
          title: "Traveller details and documents",
          body: (
            <ul>
              <li>Enter names exactly as they appear on the {OFFER.international ? "ID or passport" : "government ID"} each traveller will carry. Airlines may refuse boarding or charge for name corrections.</li>
              <li>You are responsible for {OFFER.international ? "valid ID, passports, visas, health requirements and any permits" : "valid ID and any permits"} needed for your trip.{OFFER.visa && " Our visa help is advice and paperwork support; the decision rests with the embassy or authority."}</li>
              <li>Reach the airport, hotel or pick-up point in good time. A missed flight or no-show is treated as the service provider&apos;s rules say. The fare is usually not refundable, but on flights you can still claim the airport taxes and fees.</li>
            </ul>
          ),
        },
        {
          title: "Changes and cancellations",
          body: (
            <>
              <p>{SELF_CANCEL ? "You can cancel from My trips or by calling us." : "To cancel, call or email us with your booking reference."} What you get back depends on the service provider&apos;s rules and is explained in our <Link href="/refund-policy">cancellation and refund policy</Link>.</p>
              <p>Airlines sometimes change schedules or cancel flights. When that happens we tell you as soon as we hear and help you take the airline&apos;s offer, such as another flight or a refund.</p>
            </>
          ),
        },
        ...(OFFER.insurance ? [{
          title: "Travel insurance (TripSafe)",
          body: <p>Travel insurance offered at checkout is issued by the insurer named on your policy. Claims are decided by the insurer under its policy wording. We help you file a claim but can&apos;t decide it.</p>,
        }] : []),
        {
          title: "Using the website fairly",
          body: (
            <ul>
              <li>Don&apos;t use bots, scrapers or automated tools to search or copy prices. We limit repeated searches to keep the service working for everyone.</li>
              <li>Don&apos;t make speculative, false or duplicate bookings, or use someone else&apos;s payment method without permission.</li>
              <li>We may suspend an account or cancel bookings that break these rules.</li>
            </ul>
          ),
        },
        {
          title: "Our responsibility",
          body: (
            <>
              <p>We take care to book exactly what you chose and to pass on what service providers tell us. We are not responsible for what a service provider does or fails to do, such as delays, overbooking, lost baggage or the standard of a hotel, but we will help you take it up with them.</p>
              <p>Where the law allows, our liability for a booking is limited to the amount you paid us for it. Nothing in these terms limits your rights under the Consumer Protection Act, 2019.</p>
            </>
          ),
        },
        {
          title: "Content and trademarks",
          body: <p>The website&apos;s design, text and software belong to us or our licensors. {OFFER.insurance ? "Airline, hotel and insurer" : "Airline and hotel"} names and logos belong to their owners and are shown only to describe what you are booking.</p>,
        },
        {
          title: "Law and disputes",
          body: <p>These terms are governed by the laws of India. If we can&apos;t settle a complaint between us, the courts at Hyderabad, Telangana will have jurisdiction, without affecting your right to approach a consumer commission.</p>,
        },
        {
          title: "Complaints and contact",
          body: (
            <>
              <p>Write to us first and we will reply within 48 hours. If you are not satisfied, write to our grievance officer:</p>
              <GrievanceBlock s={s} />
              <ContactBlock s={s} />
              <p>We may update these terms. The date at the top shows the latest version. The terms in force when you booked apply to that booking.</p>
            </>
          ),
        },
      ]}
    />
  );
}
