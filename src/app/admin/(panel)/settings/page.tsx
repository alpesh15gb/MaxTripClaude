import { Car, Check, CircleAlert, CreditCard, Plane, Webhook, X } from "lucide-react";
import { loadRateCard } from "@/lib/providers/tripsafe";
import { supplierMode } from "@/lib/providers";
import { paymentMode } from "@/lib/payments";
import { getSettings } from "@/lib/pricing";
import { appUrl } from "@/lib/admin/recovery";
import { cn } from "@/lib/format";
import { CopyButton } from "@/components/admin/client";
import { BrandForm } from "@/components/admin/brand-form";
import { PageHeader, Panel } from "@/components/admin/ui";
import { Badge } from "@/components/ui";

export const metadata = { title: "Settings" };

const set = (k: string) => !!process.env[k]?.trim();

export default async function SettingsPage() {
  const settings = await getSettings();
  const supplier = supplierMode();
  const payment = paymentMode();
  const base = appUrl();
  const tjTest = /apitest|uat|sandbox/i.test(process.env.TRIPJACK_BASE_URL || "apitest");
  const pgTest = /uat|sandbox|test/i.test(process.env.PAYGLOCAL_BASE_URL || "uat");
  const secretOk = set("AUTH_SECRET") && (process.env.AUTH_SECRET ?? "").length >= 32 && !/^dev-secret/.test(process.env.AUTH_SECRET ?? "");
  const appUrlHttps = (process.env.APP_URL ?? "").startsWith("https://");
  // On Vercel the Neon integration may prefix its variables (e.g. MAX_DATABASE_URL).
  const dbKey = set("DATABASE_URL") ? "DATABASE_URL" : (Object.keys(process.env).find((k) => k.endsWith("_DATABASE_URL")) ?? "DATABASE_URL");
  const sqlite = (process.env[dbKey] ?? "file:").startsWith("file:");
  const rateCard = await loadRateCard();
  const cabsTest = /apitest|uat|sandbox/i.test(process.env.TRIPJACK_CABS_BASE_URL || "apitest");
  const cabsKey = set("TRIPJACK_CABS_API_KEY") || set("TRIPJACK_API_KEY");

  const groups: { title: string; icon: React.ReactNode; vars: { k: string; ok: boolean; note?: string }[] }[] = [
    {
      title: "Core",
      icon: <Webhook className="h-4 w-4" />,
      vars: [
        { k: dbKey, ok: set(dbKey), note: sqlite ? "SQLite (local)" : "External database" },
        { k: "APP_URL", ok: set("APP_URL"), note: appUrlHttps ? "HTTPS" : "Not HTTPS" },
        { k: "AUTH_SECRET", ok: secretOk, note: secretOk ? "Strong" : "Missing or default" },
      ],
    },
    {
      title: "TripJack (flights & hotels)",
      icon: <Plane className="h-4 w-4" />,
      vars: [
        { k: "SUPPLIER_MODE", ok: process.env.SUPPLIER_MODE === "tripjack", note: process.env.SUPPLIER_MODE === "tripjack" ? "tripjack" : "sandbox" },
        { k: "TRIPJACK_BASE_URL", ok: set("TRIPJACK_BASE_URL"), note: tjTest ? "Test environment" : "Production" },
        { k: "TRIPJACK_API_KEY", ok: set("TRIPJACK_API_KEY") },
      ],
    },
    {
      title: "TripJack Cabs",
      icon: <Car className="h-4 w-4" />,
      vars: [
        { k: "TRIPJACK_CABS_BASE_URL", ok: set("TRIPJACK_CABS_BASE_URL"), note: cabsTest ? "Test environment" : "Production" },
        { k: "TRIPJACK_CABS_API_KEY", ok: cabsKey, note: set("TRIPJACK_CABS_API_KEY") ? undefined : "Falls back to TRIPJACK_API_KEY" },
        { k: "TRIPJACK_CABS_AGENT_ID", ok: set("TRIPJACK_CABS_AGENT_ID") },
        { k: "TRIPJACK_CABS_AGENT_EMAIL", ok: set("TRIPJACK_CABS_AGENT_EMAIL") },
        { k: "TRIPJACK_CABS_AGENT_PHONE", ok: set("TRIPJACK_CABS_AGENT_PHONE") },
      ],
    },
    {
      title: "PayGlocal (payments)",
      icon: <CreditCard className="h-4 w-4" />,
      vars: [
        { k: "PAYMENT_MODE", ok: process.env.PAYMENT_MODE === "payglocal", note: process.env.PAYMENT_MODE === "payglocal" ? "payglocal" : "sandbox" },
        { k: "PAYGLOCAL_BASE_URL", ok: set("PAYGLOCAL_BASE_URL"), note: pgTest ? "UAT" : "Production" },
        { k: "PAYGLOCAL_MERCHANT_ID", ok: set("PAYGLOCAL_MERCHANT_ID") },
        { k: "PAYGLOCAL_PRIVATE_KID", ok: set("PAYGLOCAL_PRIVATE_KID") },
        { k: "PAYGLOCAL_PUBLIC_KID", ok: set("PAYGLOCAL_PUBLIC_KID") },
        { k: "Merchant private key", ok: set("PAYGLOCAL_PRIVATE_KEY_PEM") || set("PAYGLOCAL_PRIVATE_KEY_PATH"), note: "PAYGLOCAL_PRIVATE_KEY_PEM or _PATH" },
        { k: "PayGlocal public key", ok: set("PAYGLOCAL_PUBLIC_KEY_PEM") || set("PAYGLOCAL_PUBLIC_KEY_PATH"), note: "PAYGLOCAL_PUBLIC_KEY_PEM or _PATH" },
      ],
    },
  ];

  const checklist = [
    { t: "TripJack live API key added and SUPPLIER_MODE=tripjack", ok: supplier === "TRIPJACK" },
    { t: "TripJack base URL points to production", ok: supplier === "TRIPJACK" && !tjTest },
    { t: "TripJack Cabs key, agent details and production URL set", ok: supplier === "TRIPJACK" && cabsKey && set("TRIPJACK_CABS_AGENT_ID") && !cabsTest },
    { t: "TripSafe rates confirmed in Insurance rates", ok: rateCard.confirmed },
    { t: "PayGlocal merchant ID, key IDs and keys configured, PAYMENT_MODE=payglocal", ok: payment === "PAYGLOCAL" },
    { t: "PayGlocal base URL points to production", ok: payment === "PAYGLOCAL" && !pgTest },
    { t: "Callback & webhook URLs shared with PayGlocal support", ok: null },
    { t: "APP_URL is your public https:// domain", ok: appUrlHttps },
    { t: "AUTH_SECRET is a long random value (not the dev default)", ok: secretOk },
    { t: "Production database (PostgreSQL) instead of local SQLite", ok: !sqlite },
    { t: "Seeded demo accounts removed or passwords changed", ok: null },
    { t: "Support phone & email set below", ok: !!settings["brand.supportPhone"] && !!settings["brand.supportEmail"] },
  ];
  const done = checklist.filter((c) => c.ok).length;

  return (
    <div className="animate-fade-up">
      <PageHeader title="Settings" sub="Integration status and go-live readiness. Secret values are never shown here." />

      <div className="grid gap-4 md:grid-cols-2">
        <ModeCard
          icon={<Plane className="h-5 w-5" />}
          title="Supplier · TripJack"
          live={supplier === "TRIPJACK"}
          liveText={tjTest ? "Live API · test environment" : "Live API · production"}
          mockText="Sandbox data — realistic, deterministic results. No real tickets are issued."
          extra="Flights, hotels and cabs switch together. TripSafe insurance is priced from Insurance rates and issued on TripJack."
        />
        <ModeCard
          icon={<CreditCard className="h-5 w-5" />}
          title="Payments · PayGlocal"
          live={payment === "PAYGLOCAL"}
          liveText={pgTest ? "PayGlocal · UAT environment" : "PayGlocal · production"}
          mockText="Sandbox payment page — no money moves. Customers see a MaxTravel test checkout."
        />
      </div>

      <div className="mt-5 grid gap-5 xl:grid-cols-3">
        <div className="space-y-5 xl:col-span-2">
          <Panel title="Environment variables" sub="✓ set · ✗ missing. Values are hidden.">
            <div className="grid gap-5 md:grid-cols-2 2xl:grid-cols-4">
              {groups.map((g) => (
                <div key={g.title}>
                  <p className="mb-2 flex items-center gap-2 text-sm font-bold text-ink-800">
                    <span className="text-ink-400">{g.icon}</span>
                    {g.title}
                  </p>
                  <ul className="space-y-1.5">
                    {g.vars.map((v) => (
                      <li key={v.k} className="flex items-start gap-2 rounded-lg bg-ink-50 px-2.5 py-2">
                        <span className={cn("mt-0.5 grid h-4 w-4 shrink-0 place-items-center rounded-full", v.ok ? "bg-emerald-500 text-white" : "bg-ink-200 text-ink-500")} aria-label={v.ok ? "set" : "not set"}>
                          {v.ok ? <Check className="h-3 w-3" strokeWidth={3} /> : <X className="h-3 w-3" strokeWidth={3} />}
                        </span>
                        <span className="min-w-0">
                          <span className="block break-all font-mono text-[11px] font-semibold text-ink-800">{v.k}</span>
                          {v.note && <span className="block text-[11px] text-ink-500">{v.note}</span>}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </Panel>

          <Panel title="URLs to give PayGlocal" sub="Send these to PayGlocal support so they can register them on your merchant account.">
            <div className="space-y-3">
              {[
                { label: "Payment callback (browser return)", url: `${base}/api/payments/callback` },
                { label: "Webhook (server-to-server notification)", url: `${base}/api/payments/webhook` },
              ].map((u) => (
                <div key={u.url} className="flex flex-col gap-2 rounded-xl border border-ink-100 p-3 sm:flex-row sm:items-center">
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-semibold text-ink-500">{u.label}</p>
                    <p className="break-all font-mono text-sm text-ink-900">{u.url}</p>
                  </div>
                  <CopyButton text={u.url} label="Copy" toastText="URL copied" />
                </div>
              ))}
              {!appUrlHttps && (
                <p className="flex items-start gap-2 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900">
                  <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" /> APP_URL isn&apos;t an https:// address yet. Set it to your live domain before sharing these URLs.
                </p>
              )}
            </div>
          </Panel>

          <Panel title="Support contact" sub="Shown to customers on the site, invoices and abandoned-cart messages.">
            <BrandForm phone={settings["brand.supportPhone"]} email={settings["brand.supportEmail"]} />
          </Panel>
        </div>

        <Panel title="Go-live checklist" sub={`${done} of ${checklist.length} done`}>
          <div className="mb-4 h-2 overflow-hidden rounded-full bg-ink-100">
            <div className="h-full rounded-full bg-gradient-to-r from-brand-500 to-emerald-500" style={{ width: `${(done / checklist.length) * 100}%` }} />
          </div>
          <ul className="space-y-2.5">
            {checklist.map((c) => (
              <li key={c.t} className="flex items-start gap-2.5 text-sm">
                <span
                  className={cn("mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full", c.ok ? "bg-emerald-500 text-white" : c.ok === null ? "border-2 border-dashed border-ink-300" : "border-2 border-ink-200")}
                  aria-label={c.ok ? "done" : c.ok === null ? "manual check" : "to do"}
                >
                  {c.ok && <Check className="h-3 w-3" strokeWidth={3} />}
                </span>
                <span className={cn(c.ok ? "text-ink-500 line-through decoration-ink-300" : "text-ink-800")}>
                  {c.t}
                  {c.ok === null && <span className="ml-1 text-xs text-ink-400">(manual)</span>}
                </span>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}

function ModeCard({ icon, title, live, liveText, mockText, extra }: { icon: React.ReactNode; title: string; live: boolean; liveText: string; mockText: string; extra?: string }) {
  return (
    <div className={cn("relative overflow-hidden rounded-2xl border p-5 shadow-soft", live ? "border-emerald-200 bg-white" : "border-amber-200 bg-white")}>
      <div className={cn("absolute inset-x-0 top-0 h-1", live ? "bg-emerald-500" : "bg-amber-400")} />
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={cn("grid h-10 w-10 place-items-center rounded-xl", live ? "bg-emerald-50 text-emerald-600" : "bg-amber-50 text-amber-600")}>{icon}</span>
          <p className="font-bold text-ink-900">{title}</p>
        </div>
        <Badge tone={live ? "positive" : "attention"} dot>
          {live ? "Live" : "Sandbox"}
        </Badge>
      </div>
      <p className="mt-3 text-sm text-ink-600">{live ? liveText : mockText}</p>
      {extra && <p className="mt-1 text-xs text-ink-500">{extra}</p>}
    </div>
  );
}
