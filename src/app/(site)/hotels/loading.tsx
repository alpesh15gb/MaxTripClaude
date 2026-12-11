import { Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div className="min-h-dvh bg-ink-50 pb-16" aria-busy="true" aria-label="Loading stays">
      <div className="hero-mesh">
        <div className="container-page py-5">
          <div className="h-14 rounded-2xl bg-white/10" />
        </div>
      </div>
      <div className="container-page py-8">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="mt-2 h-4 w-72" />
        <div className="mt-6 grid gap-6 lg:grid-cols-[280px_1fr]">
          <div className="hidden space-y-4 rounded-2xl border border-ink-100 bg-white p-5 lg:block">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="space-y-2">
                <Skeleton className="h-3 w-24" />
                <Skeleton className="h-10 w-full" />
              </div>
            ))}
          </div>
          <div className="space-y-4">
            <Skeleton className="h-11 w-full rounded-xl" />
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="flex flex-col overflow-hidden rounded-2xl border border-ink-100 bg-white sm:flex-row">
                <Skeleton className="h-48 rounded-none sm:h-52 sm:w-72" />
                <div className="flex flex-1 flex-col gap-3 p-5">
                  <Skeleton className="h-3 w-20" />
                  <Skeleton className="h-5 w-2/3" />
                  <Skeleton className="h-4 w-1/3" />
                  <Skeleton className="h-6 w-40" />
                  <div className="mt-auto flex justify-end">
                    <Skeleton className="h-11 w-36" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
