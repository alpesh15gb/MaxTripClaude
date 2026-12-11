"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { cn } from "@/lib/format";

export function CopyCode({ code, className }: { code: string; className?: string }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code);
    } catch {
      const t = document.createElement("textarea");
      t.value = code;
      document.body.appendChild(t);
      t.select();
      document.execCommand("copy");
      t.remove();
    }
    setDone(true);
    setTimeout(() => setDone(false), 1800);
  };
  return (
    <button
      type="button"
      onClick={copy}
      aria-label={`Copy code ${code}`}
      className={cn(
        "inline-flex h-10 items-center gap-2 rounded-xl border border-dashed px-3 font-mono text-sm font-bold tracking-wider transition",
        done ? "border-emerald-400 bg-emerald-50 text-emerald-700" : "border-brand-300 bg-white text-brand-700 hover:bg-brand-50",
        className,
      )}
    >
      {code}
      {done ? <Check className="h-4 w-4" aria-hidden /> : <Copy className="h-4 w-4 opacity-70" aria-hidden />}
      <span className="sr-only" aria-live="polite">{done ? "Copied" : ""}</span>
    </button>
  );
}
