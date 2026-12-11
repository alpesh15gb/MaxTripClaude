import { Skeleton } from "@/components/ui";

export default function Loading() {
  return (
    <div className="min-h-dvh bg-ink-50 pb-16" aria-busy="true" aria-label="Loading booking">
      <div className="hero-mesh pb-20 pt-12">
        <div className="container-page flex items-center gap-5">
          <div className="h-20 w-20 rounded-full bg-white/15" />
          <div className="space-y-3">
            <div className="h-3 w-32 rounded bg-white/15" />
            <div className="h-8 w-72 rounded bg-white/20" />
            <div className="h-4 w-96 max-w-full rounded bg-white/10" />
          </div>
        </div>
      </div>
      <div className="container-page -mt-8 grid gap-6 lg:grid-cols-[1fr_360px]">
        <Skeleton className="h-80 w-full rounded-2xl" />
        <Skeleton className="h-72 w-full rounded-2xl" />
      </div>
    </div>
  );
}
