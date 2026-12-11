import Link from "next/link";
import { cn } from "@/lib/format";
import type { ComponentProps, ReactNode } from "react";

type Variant = "primary" | "accent" | "secondary" | "outline" | "ghost" | "danger" | "white";
type Size = "sm" | "md" | "lg" | "icon";

const base =
  "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-all duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 whitespace-nowrap";
const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white shadow-glow hover:bg-brand-700",
  accent: "bg-accent-500 text-white shadow-[0_10px_30px_-8px_rgb(255_91_27/0.55)] hover:bg-accent-600",
  secondary: "bg-brand-50 text-brand-700 hover:bg-brand-100",
  outline: "border border-ink-200 bg-white text-ink-800 hover:border-ink-300 hover:bg-ink-50",
  ghost: "text-ink-600 hover:bg-ink-100 hover:text-ink-900",
  danger: "bg-rose-600 text-white hover:bg-rose-700",
  white: "bg-white text-ink-900 shadow-soft hover:bg-ink-50",
};
const sizes: Record<Size, string> = {
  sm: "h-9 px-3.5 text-sm",
  md: "h-11 px-5 text-sm",
  lg: "h-13 px-7 text-base",
  icon: "h-10 w-10",
};

export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  return cn(base, variants[variant], sizes[size], className);
}

type Common = { variant?: Variant; size?: Size; className?: string; children: ReactNode };

export function Button({ variant, size, className, ...p }: Common & ComponentProps<"button">) {
  return <button className={buttonClass(variant, size, className)} {...p} />;
}

export function LinkButton({ variant, size, className, href, ...p }: Common & { href: string } & Omit<ComponentProps<typeof Link>, "href">) {
  return <Link href={href} className={buttonClass(variant, size, className)} {...p} />;
}
