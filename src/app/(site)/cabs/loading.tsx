import { Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div className="min-h-dvh bg-ink-50 pb-16" aria-busy="true" aria-label="Loading cabs">
      <div className="hero-mesh">
        <div className="container-page py-5">
          <div className="h-14 rounded-2xl bg-white/10" />
        </div>
      </div>
      <div className="container-page space-y-4 py-8">
        <Skeleton className="h-20 w-full rounded-2xl" />
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="grid overflow-hidden rounded-2xl border border-ink-100 bg-white md:grid-cols-[220px_1fr_200px]">
            <Skeleton className="h-36 rounded-none" />
            <div className="space-y-3 p-5">
              <Skeleton className="h-5 w-32" />
              <Skeleton className="h-4 w-48" />
              <Skeleton className="h-6 w-64" />
            </div>
            <div className="space-y-3 p-5">
              <Skeleton className="ml-auto h-7 w-24" />
              <Skeleton className="h-11 w-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
