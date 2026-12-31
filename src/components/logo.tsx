import Link from "next/link";
import { cn } from "@/lib/format";

// MaxTravel's own logo (public/brand), from the artwork the owner sent on 31 Dec 2026.
// Black letters on light backgrounds, white on dark ones; the paper plane is orange on both.
// "compact" leaves out the tagline, for small places such as the header.
const LOGO = {
  full: { w: 1585, h: 285, dark: "/brand/maxtravel-logo.png", light: "/brand/maxtravel-logo-white.png" },
  compact: { w: 1583, h: 282, dark: "/brand/maxtravel-logo-compact.png", light: "/brand/maxtravel-logo-compact-white.png" },
};

export function LogoImage({ light, tagline, className }: { light?: boolean; tagline?: boolean; className?: string }) {
  const l = tagline ? LOGO.full : LOGO.compact;
  return (
    <img
      src={light ? l.light : l.dark}
      width={l.w}
      height={l.h}
      alt="MaxTravel"
      className={cn("block w-auto select-none", className ?? "h-8")}
      draggable={false}
    />
  );
}

/** The paper plane from the logo, for square spots. */
export function LogoMark({ className }: { className?: string }) {
  return (
    <img
      src="/brand/maxtravel-mark.png"
      width={512}
      height={512}
      alt="MaxTravel"
      className={cn("object-contain", className ?? "h-9 w-9")}
      draggable={false}
    />
  );
}

export function Logo({
  href = "/",
  light,
  suffix,
  tagline,
  className,
  imgClassName,
}: {
  href?: string;
  light?: boolean;
  suffix?: string;
  tagline?: boolean;
  className?: string;
  imgClassName?: string;
}) {
  return (
    <Link href={href} className={cn("flex items-center gap-2.5", className)} aria-label="MaxTravel home">
      <LogoImage light={light} tagline={tagline} className={imgClassName ?? (tagline ? "h-10" : "h-8")} />
      {suffix && <span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider", light ? "bg-white/15 text-white" : "bg-ink-100 text-ink-600")}>{suffix}</span>}
    </Link>
  );
}
