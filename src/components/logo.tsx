"use client";
import Link from "next/link";
import { useId } from "react";
import { cn } from "@/lib/format";

export function LogoMark({ className }: { className?: string }) {
  const gid = `mt-g-${useId().replace(/:/g, "")}`;
  return (
    <svg viewBox="0 0 40 40" className={cn("h-9 w-9", className)} aria-hidden>
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#8b70ff" />
          <stop offset="1" stopColor="#4d24d1" />
        </linearGradient>
      </defs>
      <rect width="40" height="40" rx="12" fill={`url(#${gid})`} />
      <path d="M9 27 L15 13 L20 22 L25 13 L31 27" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="31" cy="11" r="3.2" fill="#ff7b3e" />
    </svg>
  );
}

export function Logo({ href = "/", light, suffix, className }: { href?: string; light?: boolean; suffix?: string; className?: string }) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5", className)} aria-label="MaxTravel home">
      <LogoMark />
      <span className={cn("text-xl font-extrabold tracking-tight", light ? "text-white" : "text-ink-900")}>
        Max<span className={light ? "text-accent-300" : "text-brand-600"}>Travel</span>
      </span>
      {suffix && <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider", light ? "bg-white/15 text-white" : "bg-ink-100 text-ink-600")}>{suffix}</span>}
    </Link>
  );
}
