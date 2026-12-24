"use client";
// Google Analytics is the only non-essential cookie on the site. It loads after a visitor accepts it here,
// and the "Cookie settings" link in the footer lets them change their mind.
import Link from "next/link";
import { useEffect, useState } from "react";
import { readChoice, writeChoice } from "@/lib/site/cookie-choice";

const OPEN = "mt:cookie-settings";

function loadAnalytics() {
  if (document.getElementById("mt-ga")) return;
  const s = document.createElement("script");
  s.id = "mt-ga";
  s.async = true;
  s.src = "/ga.js";
  document.head.appendChild(s);
}

function clearAnalyticsCookies() {
  const parts = window.location.hostname.split(".");
  const domains = ["", ...parts.map((_, i) => parts.slice(i).join(".")).filter((d) => d.includes("."))];
  for (const c of document.cookie.split("; ")) {
    const name = c.split("=")[0];
    if (!/^_ga(_|$)/.test(name)) continue;
    for (const d of domains) document.cookie = `${name}=; Max-Age=0; path=/${d ? `; domain=${d}` : ""}`;
  }
}

export function CookieConsent() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const choice = readChoice(window.localStorage);
    if (choice === "yes") loadAnalytics();
    else if (choice === null) setOpen(true);
    const show = () => setOpen(true);
    window.addEventListener(OPEN, show);
    return () => window.removeEventListener(OPEN, show);
  }, []);

  function choose(v: "yes" | "no") {
    writeChoice(window.localStorage, v);
    setOpen(false);
    if (v === "yes") return loadAnalytics();
    clearAnalyticsCookies();
    // A script that is already running can't be unloaded, so start the page again without it.
    if (document.getElementById("mt-ga")) window.location.reload();
  }

  if (!open) return null;
  const button = "h-11 flex-1 rounded-xl border border-brand-600 bg-white px-5 text-sm font-semibold text-brand-700 hover:bg-brand-50 sm:flex-none";
  return (
    <section aria-label="Cookie choice" className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-3xl rounded-2xl border border-ink-200 bg-white p-4 shadow-lift print:hidden sm:flex sm:items-center sm:gap-5 sm:p-5">
      <p className="text-sm leading-relaxed text-ink-700">
        May we use Google Analytics cookies to count visits and see which pages are used? The site works the same if you say no.{" "}
        <Link href="/privacy#cookies" className="font-semibold text-brand-700 underline underline-offset-2">How we use cookies</Link>
      </p>
      <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
        <button type="button" onClick={() => choose("no")} className={button}>Reject</button>
        <button type="button" onClick={() => choose("yes")} className={button}>Accept</button>
      </div>
    </section>
  );
}

export function CookieSettingsButton({ className }: { className?: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(OPEN))} className={className}>
      Cookie settings
    </button>
  );
}
