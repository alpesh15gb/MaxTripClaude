import { Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div className="min-h-dvh bg-ink-50 pb-16" aria-busy="true" aria-label="Loading plans">
      <div className="hero-mesh">
        <div className="container-page py-5">
          <div className="h-14 rounded-2xl bg-white/10" />
        </div>
      </div>
      <div className="container-page py-8">
        <Skeleton className="h-7 w-72" />
        <div className="mt-6 grid gap-5 lg:grid-cols-3">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="space-y-4 rounded-3xl border border-ink-100 bg-white p-6">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-6 w-40" />
              <Skeleton className="h-20 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-4 w-1/2" />
              <Skeleton className="h-12 w-full" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
