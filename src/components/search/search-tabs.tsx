"use client";
import { OFFER } from "@/lib/site/offer";
import { useState } from "react";
import { BedDouble, CarTaxiFront, Plane, ShieldCheck } from "lucide-react";
import { cn } from "@/lib/format";
import { FlightSearchForm } from "./flight-search-form";
import { HotelSearchForm } from "./hotel-search-form";
import { CabSearchForm } from "./cab-search-form";
import { InsuranceSearchForm } from "./insurance-search-form";

export type SearchTab = "flights" | "hotels" | "cabs" | "insurance";

const ALL_TABS: { key: SearchTab; label: string; Icon: typeof Plane }[] = [
  { key: "flights", label: "Flights", Icon: Plane },
  { key: "hotels", label: "Hotels", Icon: BedDouble },
  { key: "cabs", label: "Cabs", Icon: CarTaxiFront },
  { key: "insurance", label: "Insurance", Icon: ShieldCheck },
];
const TABS = ALL_TABS.filter((t) => t.key !== "insurance" || OFFER.insurance);

export function SearchTabs({ defaultTab = "flights", className }: { defaultTab?: SearchTab; className?: string }) {
  const [tab, setTab] = useState<SearchTab>(defaultTab);
  return (
    <div className={cn("rounded-3xl border border-white/60 bg-white shadow-lift", className)}>
      <div role="tablist" aria-label="What would you like to book?" className={cn("grid gap-1 border-b border-ink-100 p-2 sm:flex sm:gap-2 sm:px-4 sm:pt-3 sm:pb-0", TABS.length === 4 ? "grid-cols-4" : "grid-cols-3")}>
        {TABS.map(({ key, label, Icon }) => {
          const active = tab === key;
          return (
            <button
              key={key}
              id={`tab-${key}`}
              role="tab"
              type="button"
              aria-selected={active}
              aria-controls={`panel-${key}`}
              onClick={() => setTab(key)}
              className={cn(
                "relative flex flex-col items-center justify-center gap-1 rounded-xl px-2 py-2 text-xs font-bold transition sm:h-12 sm:flex-row sm:gap-2 sm:rounded-b-none sm:px-4 sm:text-sm",
                active ? "bg-brand-50 text-brand-700 sm:bg-transparent" : "text-ink-500 hover:bg-ink-50 hover:text-ink-800 sm:hover:bg-transparent",
              )}
            >
              <span className={cn("grid h-9 w-9 place-items-center rounded-xl transition sm:h-8 sm:w-8", active ? "bg-brand-600 text-white shadow-glow" : "bg-ink-100 text-ink-500")}>
                <Icon className="h-4.5 w-4.5" aria-hidden />
              </span>
              {label}
              {active && <span className="absolute inset-x-3 -bottom-px hidden h-0.5 rounded-full bg-brand-600 sm:block" />}
            </button>
          );
        })}
      </div>
      <div id={`panel-${tab}`} role="tabpanel" aria-labelledby={`tab-${tab}`} className="p-4 sm:p-6">
        {tab === "flights" && <FlightSearchForm />}
        {tab === "hotels" && <HotelSearchForm />}
        {tab === "cabs" && <CabSearchForm />}
        {tab === "insurance" && OFFER.insurance && <InsuranceSearchForm />}
      </div>
    </div>
  );
}
