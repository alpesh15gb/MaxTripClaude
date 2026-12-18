import type { Metadata } from "next";
import { BedDouble, Plane, TreePalm, Utensils, MapPinned } from "lucide-react";
import { EnquiryPage } from "@/components/enquiry/enquiry-page";

export const metadata: Metadata = {
  title: "Tour packages",
  description: "Holiday packages from Hyderabad to Dubai, Thailand, Bali, Singapore, Kashmir, Kerala and more, planned by the MaxTravel desk in Secunderabad.",
};

type SP = Promise<Record<string, string | string[] | undefined>>;

export default function ToursPage({ searchParams }: { searchParams: SP }) {
  const inc = [
    { i: Plane, t: "Flights" },
    { i: BedDouble, t: "Hotels" },
    { i: MapPinned, t: "Sightseeing and transfers" },
    { i: Utensils, t: "Meals as you like" },
  ];
  return (
    <EnquiryPage
      kind="TOUR"
      searchParams={searchParams}
      eyebrow="Tour packages"
      icon={<TreePalm className="h-3.5 w-3.5" />}
      title={
        <>
          Your holiday, <span className="text-accent-300">planned for you</span>
        </>
      }
      sub="Tell us where and when. Our travel desk builds a plan with flights, hotels and sightseeing, and calls you with a price."
      steps={[
        { t: "Send this form", d: "It takes about a minute." },
        { t: "We call you back", d: "A travel expert talks through what you'd like, usually within a few working hours." },
        { t: "Get your plan and price", d: "A day-by-day plan on WhatsApp or email. Change anything until it feels right." },
        { t: "Book when you're ready", d: "Pay a deposit to confirm. No charge for the plan itself." },
      ]}
      aside={
        <div className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
          <h2 className="text-base font-extrabold text-ink-900">A package can include</h2>
          <ul className="mt-3 grid grid-cols-2 gap-3">
            {inc.map(({ i: I, t }) => (
              <li key={t} className="flex items-center gap-2 text-sm text-ink-700">
                <I className="h-4 w-4 text-brand-600" aria-hidden /> {t}
              </li>
            ))}
          </ul>
        </div>
      }
    />
  );
}
