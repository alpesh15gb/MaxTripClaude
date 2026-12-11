import { Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div className="container-page min-h-dvh pb-16 pt-5" aria-busy="true" aria-label="Loading hotel">
      <Skeleton className="h-5 w-40" />
      <div className="mt-3 grid h-56 grid-cols-4 grid-rows-2 gap-2 md:h-[420px]">
        <Skeleton className="col-span-4 row-span-2 rounded-3xl md:col-span-2" />
        <Skeleton className="hidden md:block" />
        <Skeleton className="hidden md:block" />
        <Skeleton className="hidden md:block" />
        <Skeleton className="hidden md:block" />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <div className="space-y-3 rounded-2xl border border-ink-100 bg-white p-6">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-2/3" />
            <Skeleton className="h-4 w-1/2" />
            <Skeleton className="h-6 w-40" />
          </div>
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="grid gap-4 rounded-2xl border border-ink-100 bg-white p-5 md:grid-cols-[240px_1fr]">
              <Skeleton className="h-36" />
              <div className="space-y-3">
                <Skeleton className="h-5 w-40" />
                <Skeleton className="h-4 w-56" />
                <Skeleton className="h-11 w-36" />
              </div>
            </div>
          ))}
        </div>
        <Skeleton className="hidden h-72 rounded-2xl lg:block" />
      </div>
    </div>
  );
}
