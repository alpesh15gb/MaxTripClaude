import { Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div className="min-h-dvh bg-ink-50" aria-busy="true" aria-label="Loading checkout">
      <div className="hero-mesh">
        <div className="container-page flex items-center justify-between py-6">
          <div className="space-y-2">
            <div className="h-3 w-28 rounded bg-white/15" />
            <div className="h-6 w-52 rounded bg-white/20" />
          </div>
          <div className="hidden h-7 w-72 rounded-full bg-white/10 sm:block" />
        </div>
      </div>
      <div className="container-page grid gap-6 py-8 lg:grid-cols-[1fr_360px]">
        <div className="space-y-6">
          <Skeleton className="h-56 w-full rounded-2xl" />
          <Skeleton className="h-64 w-full rounded-2xl" />
          <Skeleton className="h-32 w-full rounded-2xl" />
        </div>
        <div className="space-y-4">
          <Skeleton className="h-72 w-full rounded-2xl" />
          <Skeleton className="h-40 w-full rounded-2xl" />
        </div>
      </div>
    </div>
  );
}
