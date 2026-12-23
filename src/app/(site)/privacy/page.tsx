import type { Metadata } from "next";
import { ContactBlock, LegalPage } from "@/components/legal/legal-page";
import { chatConfig } from "@/lib/chat";
import { sellerDetails } from "@/lib/legal/seller";

export const metadata: Metadata = { title: "Privacy policy", description: "How Max Travel collects, uses and protects your personal data, and the rights you have over it." };

export default async function PrivacyPage() {
  const s = await sellerDetails();
  const analytics = Boolean(process.env.GA_MEASUREMENT_ID);
  const chat = chatConfig() !== null;
  return (
    <LegalPage
      path="/privacy"
      title="Privacy policy"
      intro={
        <>
          <p>
            This policy explains what personal data {s.legalName} collects when you use this website, why, who we share it with and the rights you have. It follows India&apos;s Digital Personal Data Protection Act, 2023 and the Information Technology Act, 2000.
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
              <li><strong>Traveller details:</strong> names, gender, date of birth and, for international trips, passport details, nationality and expiry, for everyone on the booking. Give us another person&apos;s details only if they have agreed.</li>
              <li><strong>Booking details:</strong> what you booked, when and for how much, and the messages between you and our desk.</li>
              <li><strong>Payment details:</strong> Razorpay handles your card, UPI or bank details. We receive only the payment reference, the method type and whether it succeeded.</li>
              {chat && <li><strong>Chat messages:</strong> what you write or attach in our website chat, the email address you give there, and the page you were on. The chat runs on our own server.</li>}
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
              <li>To answer your questions and complaints.</li>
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
                <li>Airlines, hotels, cab operators and insurers, to provide what you booked.</li>
                <li>Our technology and booking partners, which connect us to those providers.</li>
                <li>Razorpay, to take payments and make refunds.</li>
                <li>Our email{process.env.SMS_PROVIDER || process.env.WHATSAPP_TOKEN ? ", SMS and WhatsApp" : ""} providers, to send you messages about your booking.</li>
                {analytics && <li>Google Analytics, which receives information about how the site is used.</li>}
                <li>Government and law enforcement bodies, when the law requires it.</li>
              </ul>
              <p>Some providers, such as airlines and hotels abroad, are outside India. We share data with them only to deliver your booking. We do not sell your personal data.</p>
            </>
          ),
        },
        {
          title: "How long we keep it",
          body: (
            <ul>
              <li>Booking and payment records, for as long as tax and accounting law requires, usually up to 8 years.</li>
              <li>Your account, until you ask us to close it.</li>
              <li>Search and usage records, for up to 12 months.</li>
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
          body: (
            <>
              <p>We use a small number of cookies:</p>
              <ul>
                <li>A sign-in cookie that keeps you logged in.</li>
                <li>A visitor cookie that remembers your recent searches and helps us limit automated searching.</li>
                {analytics && <li>Google Analytics cookies that count visits and pages.</li>}
                {chat && <li>A chat cookie, set only if you open the chat, that brings back your conversation.</li>}
              </ul>
              <p>You can block cookies in your browser, but signing in and booking won&apos;t work without the first one.</p>
            </>
          ),
        },
        {
          title: "Security",
          body: <p>Data travels over encrypted connections, passwords are stored hashed, admin access needs a second sign-in step, and access to booking data is limited to our staff who need it. If a breach affects your data, we will tell you and the Data Protection Board as the law requires.</p>,
        },
        {
          title: "Children",
          body: <p>Accounts are for adults. A parent or guardian books for children and gives their details on the child&apos;s behalf.</p>,
        },
        {
          title: "Grievance officer and contact",
          body: (
            <>
              <p>
                Our grievance officer{s.grievanceName ? ` is ${s.grievanceName} and` : ""} can be reached at <a href={`mailto:${s.grievanceEmail}`}>{s.grievanceEmail}</a>. We acknowledge complaints within 48 hours and aim to resolve them within one month.
              </p>
              <ContactBlock s={s} />
              <p>We may update this policy. The date at the top shows the latest version, and we will tell you by email about important changes.</p>
            </>
          ),
        },
      ]}
    />
  );
}
