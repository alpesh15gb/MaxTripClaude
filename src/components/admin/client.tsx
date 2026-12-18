"use client";
import { useActionState, useEffect, useRef, useState, useTransition, type ComponentProps, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, CheckCircle2, Copy, Info, X } from "lucide-react";
import { Button, Spinner } from "@/components/ui";
import { cn } from "@/lib/format";

/* ---------------- Toolbar filters ---------------- */

/** A GET form that submits itself whenever a control changes (keeps filters in the URL). */
export function FilterForm({ children, className, action }: { children: ReactNode; className?: string; action: string }) {
  const ref = useRef<HTMLFormElement>(null);
  const router = useRouter();
  const [pending, start] = useTransition();
  const submit = () => {
    const f = ref.current;
    if (!f) return;
    const u = new URLSearchParams();
    new FormData(f).forEach((v, k) => {
      if (typeof v === "string" && v.trim()) u.set(k, v.trim());
    });
    const s = u.toString();
    start(() => router.push(s ? `${action}?${s}` : action));
  };
  return (
    <form
      ref={ref}
      action={action}
      method="get"
      onChange={(e) => {
        const t = e.target as unknown as HTMLInputElement;
        if (t.tagName !== "INPUT" || !["text", "search"].includes(t.type)) submit();
      }}
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
      className={cn("relative flex flex-wrap items-center gap-2", pending && "opacity-70", className)}
      aria-busy={pending}
    >
      {children}
      {pending && <Spinner className="h-4 w-4 text-brand-600" />}
    </form>
  );
}

export function PillSelect({ className, active, children, ...p }: ComponentProps<"select"> & { active?: boolean }) {
  return (
    <select
      {...p}
      className={cn(
        "h-10 cursor-pointer appearance-none rounded-full border bg-white bg-[length:16px] bg-[right_10px_center] bg-no-repeat pl-4 pr-9 text-sm font-medium transition focus:outline-none focus:ring-4 focus:ring-brand-500/15",
        "bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 20 20%22><path d=%22M5.5 7.5 10 12l4.5-4.5%22 stroke=%22%23636a8a%22 stroke-width=%221.6%22 fill=%22none%22 stroke-linecap=%22round%22/></svg>')]",
        active ? "border-brand-300 bg-brand-50 text-brand-800" : "border-ink-200 text-ink-700 hover:border-ink-300",
        className,
      )}
    >
      {children}
    </select>
  );
}

/* ---------------- Toasts ---------------- */

type ToastT = { id: number; tone: "success" | "error" | "info"; text: string };
let pushToast: ((t: Omit<ToastT, "id">) => void) | null = null;
export function toast(text: string, tone: ToastT["tone"] = "success") {
  pushToast?.({ text, tone });
}
export function Toaster() {
  const [list, setList] = useState<ToastT[]>([]);
  useEffect(() => {
    pushToast = (t) => {
      const id = Date.now() + Math.random();
      setList((l) => [...l, { ...t, id }]);
      setTimeout(() => setList((l) => l.filter((x) => x.id !== id)), 4500);
    };
    return () => {
      pushToast = null;
    };
  }, []);
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-[70] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:items-end sm:px-6" aria-live="polite">
      {list.map((t) => (
        <div key={t.id} className="pointer-events-auto flex w-full max-w-sm animate-fade-up items-start gap-3 rounded-2xl bg-ink-900 px-4 py-3 text-sm text-white shadow-lift">
          {t.tone === "success" ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" /> : t.tone === "error" ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" /> : <Info className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />}
          <p className="flex-1 leading-snug">{t.text}</p>
          <button onClick={() => setList((l) => l.filter((x) => x.id !== t.id))} aria-label="Dismiss" className="text-ink-400 hover:text-white">
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

export function ToastButton({ message, tone = "info", children, ...p }: ComponentProps<typeof Button> & { message: string; tone?: ToastT["tone"] }) {
  return (
    <Button type="button" {...p} onClick={() => toast(message, tone)}>
      {children}
    </Button>
  );
}

/* ---------------- Confirm dialog bound to a server action ---------------- */

export type ActionResult = { ok: boolean; message?: string } | null;

export function ConfirmAction({
  action,
  fields = {},
  title,
  body,
  confirmLabel,
  tone = "primary",
  reason,
  children,
  variant = "outline",
  size = "sm",
  className,
  disabled,
  input,
}: {
  /** One extra typed field shown above the reason, e.g. a refund amount or a code. */
  input?: { name: string; label: string; defaultValue?: string; inputMode?: "numeric" | "decimal" | "text"; hint?: string; required?: boolean; autoComplete?: string };
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  fields?: Record<string, string>;
  title: string;
  body?: ReactNode;
  confirmLabel: string;
  tone?: "primary" | "danger";
  reason?: { label: string; placeholder?: string; required?: boolean };
  children: ReactNode;
  variant?: ComponentProps<typeof Button>["variant"];
  size?: ComponentProps<typeof Button>["size"];
  className?: string;
  disabled?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const [state, formAction, pending] = useActionState(action, null);
  const router = useRouter();
  useEffect(() => {
    if (!state) return;
    if (state.ok) {
      ref.current?.close();
      toast(state.message ?? "Done", "success");
      router.refresh();
    }
  }, [state, router]);
  return (
    <>
      <Button type="button" variant={variant} size={size} className={className} disabled={disabled} onClick={() => ref.current?.showModal()}>
        {children}
      </Button>
      <dialog ref={ref} className="m-auto w-[min(92vw,440px)] rounded-2xl p-0 shadow-lift backdrop:bg-ink-950/50 backdrop:backdrop-blur-sm">
        <form action={formAction} className="p-6">
          {Object.entries(fields).map(([k, v]) => (
            <input key={k} type="hidden" name={k} value={v} />
          ))}
          <div className="flex items-start gap-3">
            <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", tone === "danger" ? "bg-rose-50 text-rose-600" : "bg-brand-50 text-brand-600")}>
              {tone === "danger" ? <AlertTriangle className="h-5 w-5" /> : <Info className="h-5 w-5" />}
            </span>
            <div className="min-w-0 flex-1">
              <h3 className="text-base font-bold text-ink-900">{title}</h3>
              {body && <div className="mt-1 text-sm leading-relaxed text-ink-600">{body}</div>}
            </div>
          </div>
          {input && (
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500" htmlFor={`input-${title}`}>
                {input.label}
              </label>
              <input
                id={`input-${title}`}
                name={input.name}
                defaultValue={input.defaultValue}
                inputMode={input.inputMode}
                required={input.required}
                autoComplete={input.autoComplete ?? "off"}
                className="block w-full rounded-xl border border-ink-200 px-3.5 py-2.5 text-sm tabular focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
              />
              {input.hint && <p className="mt-1 text-xs text-ink-500">{input.hint}</p>}
            </div>
          )}
          {reason && (
            <div className="mt-4">
              <label className="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500" htmlFor={`reason-${title}`}>
                {reason.label}
              </label>
              <textarea
                id={`reason-${title}`}
                name="reason"
                required={reason.required}
                placeholder={reason.placeholder}
                className="block min-h-20 w-full rounded-xl border border-ink-200 px-3.5 py-2.5 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15"
              />
            </div>
          )}
          {state && !state.ok && <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{state.message}</p>}
          <div className="mt-6 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => ref.current?.close()}>
              Keep as is
            </Button>
            <Button type="submit" variant={tone === "danger" ? "danger" : "primary"} disabled={pending}>
              {pending && <Spinner className="h-4 w-4" />}
              {confirmLabel}
            </Button>
          </div>
        </form>
      </dialog>
    </>
  );
}

/* ---------------- Copy to clipboard ---------------- */

export function CopyButton({ text, label = "Copy", copiedLabel = "Copied", className, toastText, icon = true, primary }: { text: string; label?: string; copiedLabel?: string; className?: string; toastText?: string; icon?: boolean; primary?: boolean }) {
  const [done, setDone] = useState(false);
  return (
    <button
      type="button"
      className={cn(
        "inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3 text-xs font-semibold transition",
        primary
          ? cn("border-brand-600 bg-brand-600 text-white hover:bg-brand-700", done && "border-emerald-600 bg-emerald-600 hover:bg-emerald-600")
          : cn("border-ink-200 bg-white text-ink-700 hover:border-brand-300 hover:text-brand-700", done && "border-emerald-300 text-emerald-700"),
        className,
      )}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        setDone(true);
        if (toastText) toast(toastText, "success");
        setTimeout(() => setDone(false), 1800);
      }}
    >
      {icon && (done ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />)}
      {done ? copiedLabel : label}
    </button>
  );
}

/** Small inline form that runs a server action and toasts the result (e.g. a toggle). */
export function ActionForm({ action, fields, children, className }: { action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>; fields: Record<string, string>; children: ReactNode; className?: string }) {
  const [state, formAction] = useActionState(action, null);
  useEffect(() => {
    if (state) toast(state.message ?? (state.ok ? "Saved" : "Something went wrong"), state.ok ? "success" : "error");
  }, [state]);
  return (
    <form action={formAction} className={className}>
      {Object.entries(fields).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      {children}
    </form>
  );
}
