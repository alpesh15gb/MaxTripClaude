import { cn } from "@/lib/format";
import { Children, cloneElement, Fragment, isValidElement, useId, type ComponentProps, type ReactElement, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";

export const inputClass =
  "block w-full rounded-xl border border-ink-200 bg-white px-3.5 h-11 text-sm text-ink-900 placeholder:text-ink-400 transition focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 disabled:bg-ink-50";

export function Label({ children, htmlFor, className }: { children: ReactNode; htmlFor?: string; className?: string }) {
  return (
    <label htmlFor={htmlFor} className={cn("mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500", className)}>
      {children}
    </label>
  );
}

const isControl = (t: unknown) => t === Input || t === Select || t === Textarea || t === "input" || t === "select" || t === "textarea";

/** Gives the first text box, list or text area inside a field the field's id, so its label names it for screen readers. */
function wire(node: ReactNode, id: string, note: string | undefined): { node: ReactNode; id?: string } {
  if (Array.isArray(node)) {
    let found: string | undefined;
    const out = Children.map(node, (n) => {
      if (found) return n;
      const r = wire(n, id, note);
      found = r.id;
      return r.node;
    });
    return found ? { node: out, id: found } : { node };
  }
  if (!isValidElement(node)) return { node };
  const el = node as ReactElement<Record<string, unknown> & { children?: ReactNode }>;
  if (isControl(el.type)) {
    if (el.props.type === "hidden" || el.props.type === "checkbox" || el.props.type === "radio") return { node };
    const own = (el.props.id as string | undefined) ?? id;
    return { node: cloneElement(el, { id: own, "aria-describedby": el.props["aria-describedby"] ?? note }), id: own };
  }
  if ((typeof el.type === "string" || el.type === Fragment) && el.type !== "label") {
    const r = wire(el.props.children, id, note);
    if (r.id) return { node: cloneElement(el, undefined, r.node), id: r.id };
  }
  return { node };
}

export function Field({ label, hint, error, children, className }: { label?: ReactNode; hint?: ReactNode; error?: string | null; children: ReactNode; className?: string }) {
  const id = useId();
  const note = error || hint ? `${id}-note` : undefined;
  const box = wire(children, id, note);
  return (
    <div className={className}>
      {label && <Label htmlFor={box.id}>{label}</Label>}
      {box.node}
      {error ? <p id={note} className="mt-1.5 text-xs font-medium text-rose-600">{error}</p> : hint ? <p id={note} className="mt-1.5 text-xs text-ink-500">{hint}</p> : null}
    </div>
  );
}

export function Input({ className, ...p }: ComponentProps<"input">) {
  return <input className={cn(inputClass, className)} {...p} />;
}
export function Select({ className, children, ...p }: ComponentProps<"select">) {
  // The chevron is its own element on the right, so it never wraps or overlaps the text.
  const all = (className ?? "").split(/\s+/).filter(Boolean);
  const isBox = (c: string) => /^(?:[a-z]+:)*(?:w-|max-w-|min-w-|flex-|shrink|grow|basis-|col-|row-|self-|justify-self-|order-|m[trblxy]?-|-m[trblxy]?-)/.test(c);
  return (
    <span className={cn("relative block", all.filter(isBox).join(" "))}>
      <select className={cn(inputClass, "appearance-none truncate pr-10", all.filter((c) => !isBox(c)).join(" "))} {...p}>
        {children}
      </select>
      <ChevronDown aria-hidden className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
    </span>
  );
}
export function Textarea({ className, ...p }: ComponentProps<"textarea">) {
  return <textarea className={cn(inputClass, "h-auto min-h-24 py-2.5", className)} {...p} />;
}
export function Checkbox({ label, className, ...p }: ComponentProps<"input"> & { label: ReactNode }) {
  return (
    <label className={cn("flex cursor-pointer items-center gap-2.5 text-sm text-ink-700", className)}>
      <input type="checkbox" className="h-4.5 w-4.5 rounded border-ink-300 accent-brand-600" {...p} />
      {label}
    </label>
  );
}
