import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import { FileCheck2, Stamp } from "lucide-react";
import { EnquiryPage } from "@/components/enquiry/enquiry-page";

export const metadata: Metadata = pageMetadata({ title: "Visa help", description: "Tourist, business and family visit visa help for Dubai, Schengen, UK, USA, Singapore and more, from the MaxTravel desk in Secunderabad.", path: "/visa" });

type SP = Promise<Record<string, string | string[] | undefined>>;

export default function VisaPage({ searchParams }: { searchParams: SP }) {
  return (
    <EnquiryPage
      kind="VISA"
      searchParams={searchParams}
      eyebrow="Visa help"
      icon={<Stamp className="h-3.5 w-3.5" />}
      title={
        <>
          Visa help, <span className="text-accent-300">without the guesswork</span>
        </>
      }
      sub="Tell us where you're going and why. We tell you the documents, fees and timelines, and help you apply."
      steps={[
        { t: "Send this form", d: "It takes about a minute." },
        { t: "We call you back", d: "We confirm the right visa type and send you a document checklist." },
        { t: "We check your documents", d: "Share them by WhatsApp, email or at our office, and we review them before you apply." },
        { t: "Apply and track", d: "We help with the form and the appointment, and keep you posted until it's decided." },
      ]}
      aside={
        <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="flex items-center gap-2 text-base font-extrabold text-ink-900">
            <FileCheck2 className="h-4 w-4 text-brand-600" aria-hidden /> Good to know
          </h2>
          <ul className="mt-3 list-disc space-y-2 pl-5 text-sm text-ink-600">
            <li>Most countries want a passport valid for 6 months after you return.</li>
            <li>The embassy or consulate decides every visa. We help you prepare the application.</li>
            <li>Government visa fees are separate from our service fee, and we tell you both upfront.</li>
          </ul>
        </div>
      }
    />
  );
}
