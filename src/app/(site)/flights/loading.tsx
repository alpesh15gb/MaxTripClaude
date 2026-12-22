import { Skeleton } from "@/components/ui";
import { SearchProgress } from "@/components/search/search-progress";
import { ResultsSkeleton } from "@/components/flights/results-skeleton";
import { DestinationSceneSky } from "@/components/search/destination-scene";
import { FlightJourneyFromUrl } from "@/components/search/flight-journey-from-url";

export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading flights">
      <div className="border-b border-ink-100 bg-white">
        <div className="container-page py-3">
          <Skeleton className="h-14 w-full rounded-2xl md:h-[4.25rem]" />
        </div>
      </div>
      <div className="container-page pt-5">
        <Skeleton className="h-7 w-64" />
        <Skeleton className="mt-2 h-4 w-48" />
        <div className="mt-4">
          <SearchProgress steps={["Searching flights", "Checking IndiGo, Air India, Akasa Air and more", "Comparing fares and baggage", "Sorting the best options for you"]}>
            <DestinationSceneSky />
            <FlightJourneyFromUrl />
          </SearchProgress>
          <ResultsSkeleton />
        </div>
      </div>
    </div>
  );
}
