"use client";
// Building blocks shared by every search form: big tappable tiles, a searchable place picker,
// popovers that become bottom sheets on phones, native date tiles and +/- counters.
import { createPortal } from "react-dom";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { Minus, Plus, Search, X } from "lucide-react";
import { cn, fmtDate } from "@/lib/format";

export function useIsMobile() {
  const [m, setM] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 639px)");
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return m;
}

export function useDismiss(open: boolean, close: () => void, ref: React.RefObject<HTMLElement | null>, extra?: React.RefObject<HTMLElement | null>) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (ref.current?.contains(t) || extra?.current?.contains(t)) return;
      close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown, { passive: true });
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, close, ref, extra]);
}

export function useBodyLock(lock: boolean) {
  useEffect(() => {
    if (!lock) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [lock]);
}

/* ---------- Tile ---------- */

export function tileClass(compact?: boolean, extra?: string) {
  return cn(
    "group relative flex w-full min-w-0 flex-col justify-center rounded-xl border border-ink-200 bg-white text-left transition hover:border-brand-300 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/15",
    compact ? "min-h-[4.5rem] px-4 py-2.5 md:min-h-[3.25rem] md:px-3 md:py-1.5" : "min-h-[4.75rem] px-4 py-2.5",
    extra,
  );
}

export function TileBody({ label, icon, value, sub, placeholder, compact }: { label: string; icon?: ReactNode; value?: ReactNode; sub?: ReactNode; placeholder?: string; compact?: boolean }) {
  return (
    <>
      <span className={cn("flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-ink-500", compact && "md:text-[10px]")}>
        {icon}
        {label}
      </span>
      {value ? (
        <span className={cn("mt-0.5 block truncate text-lg font-extrabold leading-tight text-ink-900", compact && "md:text-sm md:font-bold")}>{value}</span>
      ) : (
        <span className={cn("mt-0.5 block truncate text-lg font-bold leading-tight text-ink-400", compact && "md:text-sm")}>{placeholder}</span>
      )}
      {sub ? <span className={cn("mt-0.5 block truncate text-xs text-ink-500", compact && "md:hidden")}>{sub}</span> : null}
    </>
  );
}

/* ---------- Floating panel: anchored dropdown on desktop, sheet on phones ---------- */

export function FloatingPanel({
  open,
  onClose,
  anchorRef,
  title,
  children,
  align = "left",
  width = 360,
  fullScreenOnMobile,
  footer,
}: {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  title: string;
  children: ReactNode;
  align?: "left" | "right";
  width?: number;
  fullScreenOnMobile?: boolean;
  footer?: ReactNode;
}) {
  const mobile = useIsMobile();
  const panelRef = useRef<HTMLDivElement>(null);
  useDismiss(open && !mobile, onClose, anchorRef, panelRef);
  useBodyLock(open && mobile);
  useEffect(() => {
    if (!open || !mobile) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, mobile, onClose]);
  if (!open) return null;

  if (mobile) {
    return createPortal(
      <div className="fixed inset-0 z-[70]" role="dialog" aria-modal="true" aria-label={title}>
        <button type="button" aria-label="Close" className="absolute inset-0 bg-ink-950/50 backdrop-blur-[2px]" onClick={onClose} />
        <div
          ref={panelRef}
          className={cn(
            "absolute inset-x-0 bottom-0 flex flex-col bg-white shadow-lift animate-fade-up",
            fullScreenOnMobile ? "top-0" : "max-h-[85dvh] rounded-t-3xl",
          )}
        >
          <div className="flex h-14 shrink-0 items-center justify-between border-b border-ink-100 px-4">
            <p className="text-base font-bold text-ink-900">{title}</p>
            <button type="button" onClick={onClose} className="grid h-11 w-11 place-items-center rounded-full text-ink-500 hover:bg-ink-100" aria-label="Close">
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          {footer && <div className="shrink-0 border-t border-ink-100 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">{footer}</div>}
        </div>
      </div>,
      document.body,
    );
  }

  return (
    <div
      ref={panelRef}
      role="dialog"
      aria-label={title}
      style={{ width }}
      className={cn("absolute top-full z-50 mt-2 max-w-[calc(100vw-2rem)] animate-fade-up rounded-2xl border border-ink-100 bg-white shadow-lift", align === "right" ? "right-0" : "left-0")}
    >
      {children}
      {footer && <div className="border-t border-ink-100 p-3">{footer}</div>}
    </div>
  );
}

/* ---------- Place picker (airports / cities) ---------- */

export interface PlaceItem {
  key: string;
  title: string;
  subtitle: string;
  badge?: string;
}

export function PlacePicker({
  label,
  icon,
  value,
  sub,
  placeholder,
  items,
  onOpen,
  onSelect,
  compact,
  className,
  emptyHint = "No matches. Try a city or airport code.",
  listTitle = "Popular",
  error,
  option,
}: {
  label: string;
  icon?: ReactNode;
  value?: ReactNode;
  sub?: ReactNode;
  placeholder: string;
  items: (q: string) => PlaceItem[];
  /** Runs when the box opens, to fetch what the list needs. */
  onOpen?: () => void;
  onSelect: (key: string) => void;
  compact?: boolean;
  className?: string;
  emptyHint?: string;
  listTitle?: string;
  error?: string | null;
  /** A setting shown under the search box, such as "Non-stop flights only". */
  option?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [hi, setHi] = useState(0);
  const anchor = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const list = open ? items(q) : [];

  useEffect(() => {
    if (open) {
      setQ("");
      setHi(0);
      requestAnimationFrame(() => inputRef.current?.focus());
    }
  }, [open]);

  const choose = (k: string) => {
    onSelect(k);
    setOpen(false);
  };

  return (
    <div ref={anchor} className={cn("relative min-w-0", className)}>
      <button type="button" onClick={() => {
        setOpen(true);
        onOpen?.();
      }} className={tileClass(compact, error ? "border-rose-300" : undefined)} aria-haspopup="dialog" aria-expanded={open}>
        <TileBody label={label} icon={icon} value={value} sub={sub} placeholder={placeholder} compact={compact} />
      </button>
      {error && <p className="mt-1 px-1 text-xs font-medium text-rose-600">{error}</p>}
      <FloatingPanel open={open} onClose={() => setOpen(false)} anchorRef={anchor} title={label} width={380} fullScreenOnMobile>
        <div className="p-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <input
              ref={inputRef}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setHi(0);
              }}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown") {
                  e.preventDefault();
                  setHi((h) => Math.min(list.length - 1, h + 1));
                } else if (e.key === "ArrowUp") {
                  e.preventDefault();
                  setHi((h) => Math.max(0, h - 1));
                } else if (e.key === "Enter") {
                  e.preventDefault();
                  if (list[hi]) choose(list[hi].key);
                }
              }}
              placeholder={placeholder}
              aria-label={`Search ${label.toLowerCase()}`}
              role="combobox"
              aria-expanded
              aria-controls={listId}
              aria-activedescendant={list[hi] ? `${listId}-${list[hi].key}` : undefined}
              className="h-12 w-full rounded-xl border border-ink-200 bg-ink-50 pl-10 pr-3 text-[15px] font-medium text-ink-900 placeholder:text-ink-400 focus:border-brand-500 focus:bg-white focus:outline-none focus:ring-4 focus:ring-brand-500/15"
            />
          </div>
          {option && <div className="mt-2 px-1">{option}</div>}
        </div>
        <p className="px-4 pb-1 text-[11px] font-bold uppercase tracking-wider text-ink-400">{q ? "Results" : listTitle}</p>
        <ul id={listId} role="listbox" className="max-h-80 overflow-y-auto px-1.5 pb-2 sm:max-h-80">
          {list.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-500">{emptyHint}</li>}
          {list.map((it, i) => (
            <li
              key={it.key}
              id={`${listId}-${it.key}`}
              role="option"
              aria-selected={i === hi}
              onMouseEnter={() => setHi(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => choose(it.key)}
              className={cn("flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2.5", i === hi ? "bg-brand-50" : "hover:bg-ink-50")}
            >
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-bold text-ink-900">{it.title}</p>
                <p className="truncate text-xs text-ink-500">{it.subtitle}</p>
              </div>
              {it.badge && <span className="rounded-lg bg-ink-100 px-2 py-1 text-xs font-extrabold tracking-wide text-ink-700">{it.badge}</span>}
            </li>
          ))}
        </ul>
      </FloatingPanel>
    </div>
  );
}

/* ---------- Date tile (native picker, big readable value) ---------- */

export function DateTile({
  label,
  value,
  min,
  max,
  onChange,
  placeholder = "Add date",
  compact,
  icon,
  onClear,
  onActivate,
  className,
  error,
}: {
  label: string;
  value?: string;
  min?: string;
  max?: string;
  onChange: (v: string) => void;
  placeholder?: string;
  compact?: boolean;
  icon?: ReactNode;
  onClear?: () => void;
  onActivate?: () => void;
  className?: string;
  error?: string | null;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const shown = value ? fmtDate(value, { day: "numeric", month: "short" }) + "’" + value.slice(2, 4) : undefined;
  const sub = value ? fmtDate(value, { weekday: "long" }) : undefined;
  const open = () => {
    onActivate?.();
    try {
      ref.current?.showPicker?.();
    } catch {
      ref.current?.focus();
    }
  };
  return (
    <div className={cn("relative min-w-0", className)}>
      <div className={tileClass(compact, cn("cursor-pointer", error && "border-rose-300"))} onClick={open}>
        <TileBody label={label} icon={icon} value={shown} sub={sub} placeholder={placeholder} compact={compact} />
        <input
          ref={ref}
          type="date"
          value={value ?? ""}
          min={min}
          max={max}
          aria-label={label}
          tabIndex={0}
          onChange={(e) => e.target.value && onChange(e.target.value)}
          onClick={(e) => {
            e.stopPropagation();
            open();
          }}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0 [color-scheme:light]"
        />
      </div>
      {onClear && value && (
        <button
          type="button"
          onClick={onClear}
          aria-label={`Remove ${label.toLowerCase()}`}
          className="absolute right-1.5 top-1.5 z-10 grid h-8 w-8 place-items-center rounded-full text-ink-400 hover:bg-ink-100 hover:text-ink-700"
        >
          <X className="h-4 w-4" />
        </button>
      )}
      {error && <p className="mt-1 px-1 text-xs font-medium text-rose-600">{error}</p>}
    </div>
  );
}

/* ---------- Popover tile (travellers, rooms…) ---------- */

export function PopoverTile({
  label,
  icon,
  value,
  sub,
  compact,
  title,
  children,
  align = "right",
  width = 340,
  className,
  doneLabel = "Done",
}: {
  label: string;
  icon?: ReactNode;
  value: ReactNode;
  sub?: ReactNode;
  compact?: boolean;
  title: string;
  children: ReactNode;
  align?: "left" | "right";
  width?: number;
  className?: string;
  doneLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLDivElement>(null);
  return (
    <div ref={anchor} className={cn("relative min-w-0", className)}>
      <button type="button" onClick={() => setOpen((o) => !o)} className={tileClass(compact)} aria-haspopup="dialog" aria-expanded={open}>
        <TileBody label={label} icon={icon} value={value} sub={sub} compact={compact} />
      </button>
      <FloatingPanel
        open={open}
        onClose={() => setOpen(false)}
        anchorRef={anchor}
        title={title}
        align={align}
        width={width}
        footer={
          <button type="button" onClick={() => setOpen(false)} className="h-11 w-full rounded-xl bg-brand-600 text-sm font-bold text-white hover:bg-brand-700">
            {doneLabel}
          </button>
        }
      >
        {children}
      </FloatingPanel>
    </div>
  );
}

/* ---------- Counter ---------- */

export function Counter({ label, sub, value, min, max, onChange }: { label: string; sub?: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-bold text-ink-900">{label}</p>
        {sub && <p className="text-xs text-ink-500">{sub}</p>}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          onClick={() => onChange(value - 1)}
          disabled={value <= min}
          aria-label={`Fewer ${label.toLowerCase()}`}
          className="grid h-10 w-10 place-items-center rounded-full border border-ink-200 text-ink-700 transition hover:border-brand-400 hover:text-brand-700 disabled:opacity-35"
        >
          <Minus className="h-4 w-4" />
        </button>
        <span className="w-8 text-center text-base font-extrabold tabular text-ink-900" aria-live="polite">
          {value}
        </span>
        <button
          type="button"
          onClick={() => onChange(value + 1)}
          disabled={value >= max}
          aria-label={`More ${label.toLowerCase()}`}
          className="grid h-10 w-10 place-items-center rounded-full border border-ink-200 text-ink-700 transition hover:border-brand-400 hover:text-brand-700 disabled:opacity-35"
        >
          <Plus className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/* ---------- Segmented control ---------- */

export function Segmented<T extends string>({ options, value, onChange, className, size = "md", label }: { options: { value: T; label: string; icon?: ReactNode }[]; value: T; onChange: (v: T) => void; className?: string; size?: "sm" | "md"; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className={cn("inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-ink-100 p-1 scrollbar-none", className)}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-lg font-semibold transition",
            size === "sm" ? "h-8 px-3 text-xs" : "h-9 px-3.5 text-sm",
            value === o.value ? "bg-white text-brand-700 shadow-sm" : "text-ink-600 hover:text-ink-900",
          )}
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ---------- Compact shell: slim bar on desktop, summary pill on phones ---------- */

export function CompactShell({ summary, children, className }: { summary: ReactNode; children: ReactNode; className?: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={cn("w-full", className)}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="flex w-full items-center gap-3 rounded-2xl border border-ink-200 bg-white px-4 py-2.5 text-left shadow-soft md:hidden"
      >
        <span className="min-w-0 flex-1">{summary}</span>
        <span className="shrink-0 rounded-lg bg-brand-50 px-3 py-1.5 text-xs font-bold text-brand-700">{open ? "Close" : "Edit"}</span>
      </button>
      <div className={cn(open ? "mt-3 block" : "hidden", "md:mt-0 md:block")}>{children}</div>
    </div>
  );
}

export function SearchButton({ pending, compact, className, children = "Search", onIntent }: { pending?: boolean; compact?: boolean; className?: string; children?: ReactNode; onIntent?: () => void }) {
  return (
    <button
      type="submit"
      onPointerEnter={onIntent}
      onFocus={onIntent}
      onTouchStart={onIntent}
      disabled={pending}
      aria-busy={pending}
      className={cn(
        "inline-flex items-center justify-center gap-2 rounded-xl bg-accent-500 font-bold text-white shadow-[0_10px_30px_-8px_rgb(255_91_27/0.55)] transition hover:bg-accent-600 active:scale-[0.98] disabled:opacity-80",
        compact ? "h-13 px-6 text-base md:h-auto md:min-h-[3.25rem] md:px-5 md:text-sm" : "h-14 px-8 text-base",
        className,
      )}
    >
      {pending ? (
        <svg className="h-5 w-5 animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden>
          <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.3" strokeWidth="3" />
          <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
        </svg>
      ) : (
        <Search className="h-5 w-5" aria-hidden />
      )}
      {children}
    </button>
  );
}

export const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
