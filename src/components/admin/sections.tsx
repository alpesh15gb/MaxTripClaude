"use client";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { Undo2 } from "lucide-react";
import { Button, Spinner } from "@/components/ui";
import { cn } from "@/lib/format";

export interface Section {
  id: string;
  label: string;
  icon?: ReactNode;
  /** A small mark beside the label, e.g. how many things need attention. */
  badge?: ReactNode;
  content: ReactNode;
}

const Go = createContext<(id: string) => void>(() => {});

/**
 * One page in parts. Every part stays mounted, so something half typed in one is still there after looking at
 * another. The open part is in the address (?section=), so a reload or a link comes back to it.
 */
export function Sections({ sections, initial, layout = "top", label }: { sections: Section[]; initial?: string; layout?: "top" | "side"; label: string }) {
  const first = sections[0].id;
  const [on, setOn] = useState(sections.some((s) => s.id === initial) ? initial! : first);
  const go = (id: string) => {
    setOn(id);
    const u = new URL(window.location.href);
    if (id === first) u.searchParams.delete("section");
    else u.searchParams.set("section", id);
    window.history.replaceState(null, "", u);
    window.scrollTo({ top: 0 });
  };
  const side = layout === "side";
  return (
    <Go.Provider value={go}>
      <div className={cn(side && "lg:grid lg:grid-cols-[212px_minmax(0,1fr)] lg:gap-8")}>
        <nav
          aria-label={label}
          className={cn("scrollbar-none -mx-4 mb-5 flex gap-1 overflow-x-auto border-b border-ink-100 px-4 sm:mx-0 sm:px-0", side && "lg:sticky lg:top-24 lg:mb-0 lg:flex-col lg:self-start lg:overflow-visible lg:border-0")}
        >
          {sections.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => go(s.id)}
              aria-current={on === s.id ? "page" : undefined}
              className={cn(
                "flex h-11 shrink-0 items-center gap-2.5 whitespace-nowrap border-b-2 px-3 text-sm font-semibold transition",
                on === s.id ? "border-brand-600 text-brand-700" : "border-transparent text-ink-500 hover:text-ink-900",
                side && cn("lg:w-full lg:rounded-xl lg:border-0", on === s.id ? "lg:bg-white lg:shadow-soft" : "lg:hover:bg-ink-100"),
              )}
            >
              {s.icon}
              <span className={cn(side && "lg:flex-1 lg:text-left")}>{s.label}</span>
              {s.badge}
            </button>
          ))}
        </nav>
        {sections.map((s) => (
          <div key={s.id} hidden={on !== s.id} className="min-w-0">
            {s.content}
          </div>
        ))}
      </div>
    </Go.Provider>
  );
}

/** Opens another part of the same page. */
export function SectionLink({ to, children, className }: { to: string; children: ReactNode; className?: string }) {
  const go = useContext(Go);
  return (
    <button type="button" onClick={() => go(to)} className={cn("whitespace-nowrap text-sm font-semibold text-brand-600 hover:text-brand-700", className)}>
      {children}
    </button>
  );
}

/** Save and undo for a form. It follows the page while something is unsaved, and leaving the page asks first. */
export function SaveBar({ dirty, saving, label = "Save changes", disabled, onDiscard }: { dirty: boolean; saving: boolean; label?: string; disabled?: boolean; onDiscard: () => void }) {
  useEffect(() => {
    if (!dirty) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [dirty]);
  return (
    <div className={cn("flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3", dirty ? "sticky bottom-4 z-10 border-brand-200 bg-white shadow-lift" : "border-ink-100 bg-white shadow-soft")}>
      <p className={cn("text-sm", dirty ? "font-semibold text-ink-900" : "text-ink-500")} aria-live="polite">
        {saving ? "Saving…" : dirty ? "You have unsaved changes" : "No unsaved changes"}
      </p>
      <div className="flex gap-2">
        {dirty && (
          <Button type="button" variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
            <Undo2 className="h-4 w-4" /> Undo
          </Button>
        )}
        <Button type="submit" size="sm" disabled={disabled || saving || !dirty} aria-busy={saving}>
          {saving && <Spinner className="h-4 w-4" />}
          {label}
        </Button>
      </div>
    </div>
  );
}
