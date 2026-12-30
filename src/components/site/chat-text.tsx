import { Fragment } from "react";

// A chat message with the site's own addresses, phone numbers and emails as links. `web` also links https addresses:
// only for what our staff wrote.
const PARTS = /((?<![\w/.:-])\/(?:refund-policy|shipping-policy|insurance|contact|privacy|flights|hotels|trips|tours|terms|visa|fees|cabs)(?![\w/-])|\+91[ -]?\d{5}[ -]?\d{5}|[\w.+-]+@[\w-]+(?:\.[\w-]+)+|https:\/\/[^\s<>"]+)/g;

export function ChatText({ text, web, className = "font-semibold underline underline-offset-2" }: { text: string; web?: boolean; className?: string }) {
  return (
    <>
      {text.split(PARTS).map((p, i) => {
        if (i % 2 === 0) return <Fragment key={i}>{p}</Fragment>;
        if (p.startsWith("https://")) {
          if (!web) return <Fragment key={i}>{p}</Fragment>;
          const end = p.match(/[.,;:!?)]+$/)?.[0] ?? "";
          const url = p.slice(0, p.length - end.length);
          return <Fragment key={i}><a href={url} target="_blank" rel="noopener noreferrer" className={`${className} break-all`}>{url}</a>{end}</Fragment>;
        }
        const href = p.startsWith("/") ? p : p.startsWith("+") ? `tel:${p.replace(/[^\d+]/g, "")}` : `mailto:${p}`;
        return <a key={i} href={href} className={className}>{p.startsWith("/") ? `maxtravel.in${p}` : p}</a>;
      })}
    </>
  );
}
