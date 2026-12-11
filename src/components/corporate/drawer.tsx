"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";

/** URL-driven side drawer: open by linking to a ?param, close by going back to closeHref (Esc works too). */
export function Drawer({ title, sub, closeHref, children }: { title: string; sub?: string; closeHref: string; children: ReactNode }) {
  const router = useRouter();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && router.push(closeHref, { scroll: false });
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [closeHref, router]);
  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-labelledby="drawer-title">
      <Link href={closeHref} scroll={false} aria-label="Close" className="absolute inset-0 bg-ink-950/40 backdrop-blur-[2px]" />
      <div className="absolute inset-y-0 right-0 flex w-full max-w-xl animate-fade-up flex-col bg-white shadow-lift sm:rounded-l-3xl">
        <div className="flex items-start justify-between gap-4 border-b border-ink-100 px-6 py-5">
          <div>
            <h2 id="drawer-title" className="text-lg font-extrabold text-ink-900">
              {title}
            </h2>
            {sub && <p className="mt-0.5 text-sm text-ink-500">{sub}</p>}
          </div>
          <Link href={closeHref} scroll={false} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl text-ink-500 hover:bg-ink-100">
            <X className="h-5 w-5" />
          </Link>
        </div>
        <div className="flex-1 overflow-y-auto px-6 py-6">{children}</div>
      </div>
    </div>
  );
}
