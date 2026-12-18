"use client";
// The route's loading screen has no search params, so it reads the route from the address bar.
import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { FlightJourney } from "./search-scene";

function FromUrl() {
  const sp = useSearchParams();
  const code = (k: string) => (sp.get(k) ?? "").toUpperCase().slice(0, 3) || undefined;
  return <FlightJourney from={code("from")} to={code("to")} roundTrip={!!sp.get("ret")} />;
}

export function FlightJourneyFromUrl() {
  return (
    <Suspense fallback={<FlightJourney />}>
      <FromUrl />
    </Suspense>
  );
}
