import { SearchProgress } from "@/components/search/search-progress";
import { HotelScan } from "@/components/search/search-scene";
import { HotelResultsSkeleton } from "@/components/hotels/results-skeleton";

export default function Loading() {
  return (
    <div className="min-h-dvh bg-ink-50 pb-16" aria-busy="true" aria-label="Loading stays">
      <div className="hero-mesh">
        <div className="container-page py-5">
          <div className="h-14 rounded-2xl bg-white/10" />
        </div>
      </div>
      <div className="container-page py-6">
        <SearchProgress steps={["Finding stays", "Checking room availability", "Comparing prices and offers", "Sorting the best stays for you"]} expectMs={8000}>
          <HotelScan />
        </SearchProgress>
        <HotelResultsSkeleton />
      </div>
    </div>
  );
}
