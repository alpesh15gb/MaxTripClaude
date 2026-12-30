import type { Metadata } from "next";
import { pageMetadata } from "@/lib/site/seo";
import { OFFER } from "@/lib/site/offer";
import { isAbroad } from "@/lib/enquiry-options";
import Link from "next/link";
import { ArrowRight, BedDouble, Mountain, Plane, Sun, TreePalm, Utensils, MapPinned, Waves, Building2 } from "lucide-react";
import { EnquiryPage } from "@/components/enquiry/enquiry-page";

export const metadata: Metadata = pageMetadata({ title: "Tour packages", description: `Holiday packages from Hyderabad to ${OFFER.international ? "Dubai, Thailand, Bali, Singapore, Kashmir, Kerala" : "Kashmir, Kerala, Goa, Himachal, Andaman"} and more, planned by the MaxTravel desk in Secunderabad.`, path: "/tours" });

// Starting points for an enquiry, not fixed packages: no prices here, because the desk quotes each
// plan for the dates and hotels the traveller picks. A card fills in the place and nights.
const ALL_IDEAS = [
  { d: "Dubai", n: 5, icon: Building2, t: "Dubai city and desert", s: "Burj Khalifa, a desert safari and a dhow cruise dinner." },
  { d: "Thailand", n: 6, icon: Waves, t: "Thailand, Phuket and Krabi", s: "Island hopping, beaches and Phuket's old town." },
  { d: "Bali", n: 6, icon: TreePalm, t: "Bali for two", s: "Ubud's rice terraces, temples and beach villas." },
  { d: "Singapore", n: 4, icon: Sun, t: "Singapore with family", s: "Sentosa, Gardens by the Bay and a night safari." },
  { d: "Kashmir", n: 5, icon: Mountain, t: "Kashmir valleys", s: "Srinagar houseboats, Gulmarg and Pahalgam." },
  { d: "Kerala", n: 5, icon: Waves, t: "Kerala backwaters", s: "Munnar's tea hills and an Alleppey houseboat." },
  { d: "Goa", n: 4, icon: Sun, t: "Goa beaches", s: "Beach stays, old churches and a river cruise." },
  { d: "Himachal", n: 6, icon: Mountain, t: "Shimla and Manali", s: "Hill towns, pine forests and Solang Valley." },
  { d: "Andaman", n: 5, icon: TreePalm, t: "Andaman islands", s: "Havelock's beaches, snorkelling and the Cellular Jail." },
  { d: "Rajasthan", n: 6, icon: Building2, t: "Rajasthan forts and palaces", s: "Jaipur, Jodhpur and Udaipur by road." },
] as const;
const IDEAS = ALL_IDEAS.filter((i) => OFFER.international || !isAbroad(i.d)).slice(0, 6);

function Ideas() {
  return (
    <section aria-labelledby="ideas">
      <h2 id="ideas" className="text-xl font-extrabold tracking-tight text-ink-900 sm:text-2xl">Holiday ideas</h2>
      <p className="mt-1 text-sm text-ink-500">Pick one to start your enquiry. We shape the plan and price around your dates.</p>
      <ul className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {IDEAS.map(({ d, n, icon: I, t, s }) => (
          <li key={d}>
            <Link
              href={`/tours?d=${encodeURIComponent(d)}&n=${n}#enquiry`}
              className="group flex h-full flex-col rounded-2xl border border-ink-100 bg-white p-5 shadow-soft transition hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-lift"
            >
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand-600 transition group-hover:bg-brand-600 group-hover:text-white">
                <I className="h-5 w-5" aria-hidden />
              </span>
              <span className="mt-3 block text-base font-extrabold text-ink-900">{t}</span>
              <span className="mt-1 block flex-1 text-sm text-ink-600">{s}</span>
              <span className="mt-4 flex items-center justify-between text-sm">
                <span className="font-semibold text-ink-500">{n} nights, flexible</span>
                <span className="inline-flex items-center gap-1 font-bold text-brand-700">
                  Plan this <ArrowRight className="h-4 w-4 transition group-hover:translate-x-0.5" aria-hidden />
                </span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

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
        { t: "We call you back", d: "Our desk talks through what you'd like, usually within a few working hours." },
        { t: "Get your plan and price", d: "A day-by-day plan on WhatsApp or email. Change anything until it feels right." },
        { t: "Book when you're ready", d: "Pay a deposit to confirm. No charge for the plan itself." },
      ]}
      below={<Ideas />}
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
