import { gatewayName } from "@/lib/payments/names";
import { paymentMode } from "@/lib/payments/real-money";
import { OFFER } from "@/lib/site/offer";
import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import { ContactBlock, GrievanceBlock, LegalPage } from "@/components/legal/legal-page";
import { chatConfig } from "@/lib/chat";
import { aiReady } from "@/lib/livechat/ai";
import { chatSettings } from "@/lib/livechat/settings";
import { sellerDetails } from "@/lib/legal/seller";
import { RETENTION_KEYS, retentionDays } from "@/lib/legal/retention-days";
import { analyticsId } from "@/lib/site/cookie-choice";

export const metadata: Metadata = pageMetadata({ title: "Privacy policy", description: "How Max Travel collects, uses and protects your personal data, and the rights you have over it.", path: "/privacy" });

export default async function PrivacyPage() {
  const gateway = gatewayName(paymentMode());
  const s = await sellerDetails();
  const analytics = analyticsId() !== null;
  const idDays = retentionDays(s.settings[RETENTION_KEYS.travellerIds]);
  const enquiryDays = retentionDays(s.settings[RETENTION_KEYS.enquiries]);
  const own = chatSettings(s.settings).on;
  const chat = own || chatConfig() !== null;
  const ai = own && aiReady();
  return (
    <LegalPage
      path="/privacy"
      title="Privacy policy"
      intro={
        <>
          <p>
            This policy explains what personal data {s.legalName} collects when you use this website, why, who we share it with and the rights you have. It is written around India&apos;s Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.
          </p>
          <p>We are the data fiduciary for the data described here. You can reach us at <a href={`mailto:${s.grievanceEmail}`} className="font-semibold text-brand-700">{s.grievanceEmail}</a>.</p>
        </>
      }
      sections={[
        {
          title: "What we collect",
          body: (
            <ul>
              <li><strong>Account details:</strong> your name, email address, mobile number and a scrambled (hashed) form of your password.</li>
              <li><strong>Traveller details:</strong> names, gender, {OFFER.international ? "date of birth and, for international trips, passport details, nationality and expiry" : "and date of birth or passport details"}, for everyone on the booking. We ask for birth dates and passport details only when the airline{OFFER.insurance && " or insurer"} needs them. Give us another person&apos;s details only if they have agreed.</li>
              <li><strong>Booking details:</strong> what you booked, when and for how much, and the messages between you and our desk.</li>
              <li><strong>Enquiry details:</strong> {OFFER.visa ? "for tours and visas, your name, mobile number, email, trip plans, and for visas your nationality and whether you hold a passport" : "for tours, your name, mobile number, email and trip plans"}. We don&apos;t ask for documents on the website.</li>
              <li><strong>Company details:</strong> for business accounts, the company&apos;s name, GSTIN and address, and the names, work email addresses and phone numbers of the people who use the account.</li>
              <li><strong>Payment details:</strong> {gateway} handles your card, UPI or bank details. We receive only the payment reference, the method type and whether it succeeded.</li>
              {chat && <li><strong>Chat messages:</strong> {own ? "what you write in our website chat, the name, number or email address you give there, and the page you were on" : "what you write or attach in our website chat, the email address you give there, and the page you were on"}. The chat runs on our own server.</li>}
              <li><strong>Usage details:</strong> searches you run, pages you visit, your device and browser, and your network address, used to keep the site working and secure.</li>
            </ul>
          ),
        },
        {
          title: "Why we use it",
          body: (
            <ul>
              <li>To make, change and cancel your bookings and send you tickets, vouchers and updates about your trip.</li>
              <li>To take payments, issue refunds and keep the invoices and records that tax law requires.</li>
              <li>To answer your questions and complaints, and to reply to {OFFER.visa ? "tour and visa" : "tour"} enquiries.</li>
              <li>To contact you about a booking you started and didn&apos;t finish. Tell us if you don&apos;t want this.</li>
              <li>To keep accounts safe, such as limiting repeated sign-in attempts and preventing fraud.</li>
              <li>To understand which routes and pages are used, so we can improve the site.</li>
              <li>To send offers, only if you have agreed. You can stop them at any time.</li>
            </ul>
          ),
        },
        {
          title: "Who we share it with",
          body: (
            <>
              <p>We share only what each party needs:</p>
              <ul>
                <li>{OFFER.insurance ? "Airlines, hotels, cab operators and insurers" : "Airlines, hotels and cab operators"}, to provide what you booked.</li>
                <li>Our technology and booking partners, which connect us to those providers.</li>
                <li>{gateway}, to take payments and make refunds.{gateway !== "Razorpay" && process.env.RAZORPAY_KEY_ID?.trim() ? " Razorpay handled some earlier payments and still makes their refunds." : ""}</li>
                <li>Our email{process.env.SMS_PROVIDER || process.env.WHATSAPP_TOKEN ? ", SMS and WhatsApp" : ""} providers, to send you messages about your booking.</li>
                {ai && <li>Anthropic, whose AI service (Claude) writes the first answers in our website chat. It receives the messages in that chat, but not your bookings or account details. Please don&apos;t write card or passport numbers there.</li>}
                {analytics && <li>Google Analytics, which receives information about how the site is used, only if you accept its cookies.</li>}
                <li>Government and law enforcement bodies, when the law requires it.</li>
              </ul>
              <p>{OFFER.international && "Some providers, such as airlines and hotels abroad, are outside India. We share data with them only to deliver your booking. "}{ai && "Anthropic is outside India too. "}We do not sell your personal data.</p>
            </>
          ),
        },
        {
          title: "How long we keep it",
          body: (
            <ul>
              <li>Booking and payment records, for as long as tax and accounting law requires, usually up to 8 years.</li>
              {idDays ? (
                <li>Passport details and birth dates on a booking, until {idDays} days after the trip ends. We delete them from bookings that were never paid for after the same time.</li>
              ) : (
                <li>Passport details and birth dates, with the booking they were given for. You can ask us to delete them once the trip is over.</li>
              )}
              <li>Your account and the travellers you saved in it, until you remove them or ask us to close the account.</li>
              <li>{OFFER.visa ? "Tour and visa enquiries" : "Enquiries"}, {enquiryDays ? `until ${enquiryDays} days after we last worked on them` : "until you ask us to delete them"}.</li>
              {own && <li>Website chats, {enquiryDays ? `until ${enquiryDays} days after the last message` : "until you ask us to delete them"}.</li>}
              <li>Search and usage records, for about 6 months after your last visit.</li>
              <li>Records of the consent you gave, for as long as we hold the details it covers.</li>
            </ul>
          ),
        },
        {
          title: "Your rights",
          body: (
            <>
              <p>You can ask us to:</p>
              <ul>
                <li>Tell you what personal data we hold about you and who we have shared it with.</li>
                <li>Correct or complete it.</li>
                <li>Delete it, unless we must keep it by law, for example for a past booking&apos;s invoice.</li>
                <li>Stop using it for offers, or withdraw any consent you gave.</li>
                <li>Name someone to exercise these rights for you if you die or can&apos;t act yourself.</li>
              </ul>
              <p>Write to <a href={`mailto:${s.grievanceEmail}`}>{s.grievanceEmail}</a> from the email on your account. We reply within 30 days. If you are not satisfied, you can complain to the Data Protection Board of India.</p>
            </>
          ),
        },
        {
          title: "Cookies",
          id: "cookies",
          body: (
            <>
              <p>These cookies are needed for the site to work, or for something you asked for:</p>
              <ul>
                <li>A sign-in cookie that keeps you logged in.</li>
                <li>A visitor cookie, kept for a year, that lets you open a booking you made without an account and helps us limit automated searching. We also use it to see where people stop in a booking.</li>
                {chat && <li>A chat cookie, set only if you open the chat, that brings back your conversation.</li>}
              </ul>
              {analytics && <p>Google Analytics cookies, which count visits and pages, are optional. They are set only if you accept them, and you can change your mind with &quot;Cookie settings&quot; at the foot of any page.</p>}
              <p>You can block cookies in your browser, but signing in and booking won&apos;t work without the first one.</p>
            </>
          ),
        },
        {
          title: "Security",
          body: <p>Data travels over encrypted connections, passwords are stored hashed, passport details and birth dates are stored encrypted, admin access needs a second sign-in step, and access to booking data is limited to our staff who need it. If a breach affects your data, we will tell you and the Data Protection Board as the law requires.</p>,
        },
        {
          title: "Children",
          body: <p>Accounts are for adults. A parent or guardian books for children and gives their details on the child&apos;s behalf.</p>,
        },
        {
          title: "Grievance officer and contact",
          body: (
            <>
              <GrievanceBlock s={s} />
              <ContactBlock s={s} />
              <p>We may update this policy. The date at the top shows the latest version, and we will tell you by email about important changes.</p>
            </>
          ),
        },
      ]}
    />
  );
}
