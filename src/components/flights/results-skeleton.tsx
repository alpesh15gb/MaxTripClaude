import { Skeleton } from "@/components/ui";

/** Placeholder for the filters and flight cards while results load. */
export function ResultsSkeleton() {
  return (
    <div className="mt-5 grid gap-6 lg:grid-cols-[17.5rem_minmax(0,1fr)]" aria-hidden>
      <div className="hidden space-y-4 rounded-2xl border border-ink-100 bg-white p-5 lg:block">
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="space-y-2">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        ))}
      </div>
      <div className="space-y-3">
        <Skeleton className="h-14 w-full rounded-2xl" />
        {Array.from({ length: 5 }).map((_, i) => (
          <div key={i} className="rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
            <div className="flex items-center gap-4">
              <Skeleton className="h-10 w-10 rounded-xl" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-3.5 w-28" />
                <Skeleton className="h-3 w-20" />
              </div>
              <Skeleton className="hidden h-7 w-24 sm:block" />
            </div>
            <div className="mt-4 flex items-center gap-4">
              <Skeleton className="h-6 w-14" />
              <Skeleton className="h-1 flex-1" />
              <Skeleton className="h-6 w-14" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
