"use client";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { cn } from "@/lib/format";
import { tileClass, useDismiss } from "./primitives";

export interface Suggestion {
  value: string;
  /** Optional supplier id for the picked place. */
  id?: string;
  title: string;
  subtitle?: string;
  icon?: ReactNode;
}

/** Free-text tile with a suggestion list (pickup points, destinations). */
export function TextSuggest({
  label,
  icon,
  value,
  onChange,
  placeholder,
  suggest,
  compact,
  className,
  error,
  name,
  remote,
  onPick,
}: {
  label: string;
  icon?: ReactNode;
  value: string;
  onChange: (v: string) => void;
  placeholder: string;
  suggest: (q: string) => Suggestion[];
  compact?: boolean;
  className?: string;
  error?: string | null;
  name?: string;
  /** Extra suggestions fetched as the user types (debounced), shown after the local ones. */
  remote?: (q: string) => Promise<Suggestion[]>;
  /** Called when a suggestion is chosen (onChange also fires with its value). */
  onPick?: (s: Suggestion) => void;
}) {
  const [open, setOpen] = useState(false);
  const [hi, setHi] = useState(-1);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  useDismiss(open, () => setOpen(false), ref);
  const [fetched, setFetched] = useState<{ q: string; items: Suggestion[] }>({ q: "", items: [] });
  useEffect(() => {
    if (!remote || !open || value.trim().length < 3) return;
    const q = value.trim();
    const t = setTimeout(() => {
      remote(q)
        .then((items) => setFetched({ q, items }))
        .catch(() => setFetched({ q, items: [] }));
    }, 250);
    return () => clearTimeout(t);
  }, [remote, open, value]);
  const local = open ? suggest(value) : [];
  const extra = open && remote && fetched.q === value.trim() ? fetched.items.filter((r) => !local.some((l) => l.value.toLowerCase() === r.value.toLowerCase())) : [];
  const list = [...local, ...extra].slice(0, 10);
  const choose = (s: Suggestion) => {
    onChange(s.value);
    onPick?.(s);
    setOpen(false);
  };

  return (
    <div ref={ref} className={cn("relative min-w-0", className)}>
      <label htmlFor={id} className={tileClass(compact, cn("cursor-text", error && "border-rose-300"))}>
        <span className={cn("flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-500", compact && "md:text-[10px]")}>
          {icon}
          {label}
        </span>
        <input
          id={id}
          name={name}
          value={value}
          autoComplete="off"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            onChange(e.target.value);
            setOpen(true);
            setHi(-1);
          }}
          onKeyDown={(e) => {
            if (!list.length) return;
            if (e.key === "ArrowDown") {
              e.preventDefault();
              setHi((h) => Math.min(list.length - 1, h + 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setHi((h) => Math.max(0, h - 1));
            } else if (e.key === "Enter" && hi >= 0) {
              e.preventDefault();
              choose(list[hi]);
            } else if (e.key === "Escape") setOpen(false);
          }}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={open && list.length > 0}
          aria-controls={`${id}-list`}
          aria-autocomplete="list"
          className={cn(
            "mt-0.5 w-full truncate bg-transparent text-lg font-extrabold leading-tight text-ink-900 placeholder:font-bold placeholder:text-ink-400 focus:outline-none",
            compact && "md:text-sm md:font-bold",
          )}
        />
      </label>
      {error && <p className="mt-1 px-1 text-xs font-medium text-rose-600">{error}</p>}
      {open && list.length > 0 && (
        <ul id={`${id}-list`} role="listbox" className="absolute left-0 right-0 top-full z-50 mt-2 max-h-72 min-w-72 animate-fade-up overflow-y-auto rounded-2xl border border-ink-100 bg-white p-1.5 shadow-lift">
          {list.map((s, i) => (
            <li
              key={s.value + i}
              role="option"
              aria-selected={i === hi}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setHi(i)}
              onClick={() => choose(s)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5", i === hi ? "bg-brand-50" : "hover:bg-ink-50")}
            >
              {s.icon && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-ink-100 text-ink-600">{s.icon}</span>}
              <div className="min-w-0">
                <p className="truncate text-sm font-bold text-ink-900">{s.title}</p>
                {s.subtitle && <p className="truncate text-xs text-ink-500">{s.subtitle}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
