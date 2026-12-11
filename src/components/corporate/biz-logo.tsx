import Link from "next/link";

/**
 * Light MaxTravel Business wordmark for dark panels. Uses its own gradient id so it still renders when the
 * shared <Logo/> (gradient id "mt-g") also appears on the page inside a hidden element.
 */
export function BizLogoLight({ href = "/corporate/login" }: { href?: string }) {
  return (
    <Link href={href} className="flex items-center gap-2.5" aria-label="MaxTravel Business">
      <svg viewBox="0 0 40 40" className="h-9 w-9" aria-hidden>
        <defs>
          <linearGradient id="mt-g-biz" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#8b70ff" />
            <stop offset="1" stopColor="#4d24d1" />
          </linearGradient>
        </defs>
        <rect width="40" height="40" rx="12" fill="url(#mt-g-biz)" />
        <path d="M9 27 L15 13 L20 22 L25 13 L31 27" fill="none" stroke="#fff" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round" />
        <circle cx="31" cy="11" r="3.2" fill="#ff7b3e" />
      </svg>
      <span className="text-xl font-extrabold tracking-tight text-white">
        Max<span className="text-accent-300">Travel</span>
      </span>
      <span className="rounded-md bg-white/15 px-1.5 py-0.5 text-[11px] font-bold uppercase tracking-wider text-white">Business</span>
    </Link>
  );
}
