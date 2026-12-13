"use client";
import Link from "next/link";
import type { ComponentProps } from "react";
import { prefetchSearch } from "@/lib/prefetch-client";

/** A link to a search page that starts the supplier search when the pointer rests on it (or it gets focus). */
export function SearchLink({ kind, ...props }: ComponentProps<typeof Link> & { kind: "flight" | "hotel" }) {
  const href = String(props.href);
  const start = () => prefetchSearch(kind, href.split("?")[1] ?? "");
  return <Link {...props} onPointerEnter={start} onFocus={start} />;
}
