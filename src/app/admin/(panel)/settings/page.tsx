import { Car, Check, CircleAlert, CreditCard, Mail, Plane, Webhook, X } from "lucide-react";
import { supplierMode } from "@/lib/providers";
import { modeProblem, paymentMode } from "@/lib/payments";
import { gatewayName } from "@/lib/payments/names";
import { closedNotice, productIsLive, testPayment, inUseText } from "@/lib/payments/real-money";
import { razorpayTestMode } from "@/lib/payments/razorpay";
import { tripjackPayUserId } from "@/lib/providers/tripjack/account";
import { getSettings } from "@/lib/pricing";
import { appUrl } from "@/lib/admin/recovery";
import { cn } from "@/lib/format";
import { CopyButton } from "@/components/admin/client";
import { BrandForm } from "@/components/admin/brand-form";
import { LegalForm } from "@/components/admin/legal-form";
import { TestEmailButton } from "@/components/admin/test-email-button";
import { LEGAL_KEYS } from "@/lib/legal/seller";
import { RETENTION_KEYS } from "@/lib/legal/retention-days";
import { ApiKeysForm } from "@/components/admin/api-keys-form";
import { keyStatus } from "@/lib/api-keys/runtime";
import { adminTwoStepOn, currentUser, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { fmtDateTime } from "@/lib/format";
import { PageHeader, Panel } from "@/components/admin/ui";
import { Badge } from "@/components/ui";

export const metadata = { title: "Settings" };

const set = (k: string) => !!process.env[k]?.trim();

export default async function SettingsPage() {
  await requireAdmin();
  // Read the saved API keys first, so the status below shows the values in use.
  const keys = await keyStatus();
  const settings = await getSettings();
  const me = await currentUser();
  const meRow = me ? await db.user.findUnique({ where: { id: me.id }, select: { totpEnabledAt: true } }) : null;
  const keysLocked = !adminTwoStepOn()
    ? "API keys can be changed only while the admin phone code is on. Remove ADMIN_2FA=off from extra.env and rebuild."
    : !meRow?.totpEnabledAt
      ? "Set up the admin phone code on your account first, then sign in again to change API keys."
      : undefined;
  const audit = await db.adminAudit.findMany({ where: { action: { not: "refund" } }, orderBy: { at: "desc" }, take: 8 }).catch(() => []);
  const supplier = supplierMode();
  const payment = paymentMode();
  const base = appUrl();
  const tjTest = /apitest|uat|sandbox/i.test(process.env.TRIPJACK_BASE_URL || "apitest");
  const rzTest = razorpayTestMode();
  const ppTest = testPayment("PHONEPE");
  const ppHook = set("PHONEPE_WEBHOOK_USERNAME") && set("PHONEPE_WEBHOOK_PASSWORD");
  const onPhonepe = process.env.PAYMENT_MODE?.trim().toLowerCase() === "phonepe";
  const secretOk = set("AUTH_SECRET") && (process.env.AUTH_SECRET ?? "").length >= 32 && !/^dev-secret/.test(process.env.AUTH_SECRET ?? "");
  const appUrlHttps = (process.env.APP_URL ?? "").startsWith("https://");
  // On Vercel the Neon integration may prefix its variables (e.g. MAX_DATABASE_URL).
  const dbKey = set("DATABASE_URL") ? "DATABASE_URL" : (Object.keys(process.env).find((k) => k.endsWith("_DATABASE_URL")) ?? "DATABASE_URL");
  const sqlite = (process.env[dbKey] ?? "file:").startsWith("file:");
  const cabsTest = /apitest|uat|sandbox/i.test(process.env.TRIPJACK_CABS_BASE_URL || "apitest");
  const hotelTest = (k: string) => /apitest|uat|sandbox/i.test(process.env[k] || "apitest");
  const payUser = !!tripjackPayUserId();
  const smtp = set("SMTP_URL");
  const legalEnv = {
    legalName: process.env.SELLER_LEGAL_NAME?.trim(),
    gstin: process.env.SELLER_GSTIN?.trim(),
    pan: process.env.SELLER_PAN?.trim(),
    cin: process.env.SELLER_CIN?.trim(),
    grievanceName: process.env.GRIEVANCE_OFFICER?.trim(),
    grievanceEmail: process.env.GRIEVANCE_EMAIL?.trim(),
    address: process.env.SELLER_ADDRESS?.trim(),
    grievanceTitle: process.env.GRIEVANCE_TITLE?.trim(),
    grievancePhone: process.env.GRIEVANCE_PHONE?.trim(),
    grievanceHours: process.env.GRIEVANCE_HOURS?.trim(),
  };
  const saved = (k: keyof typeof LEGAL_KEYS) => settings[LEGAL_KEYS[k]] ?? "";
  const legalValues = {
    legalName: saved("legalName"),
    gstin: saved("gstin"),
    pan: saved("pan"),
    cin: saved("cin"),
    grievanceName: saved("grievanceName"),
    grievanceEmail: saved("grievanceEmail"),
    address: saved("address"),
    grievanceTitle: saved("grievanceTitle"),
    grievancePhone: saved("grievancePhone"),
    grievanceHours: saved("grievanceHours"),
    travellerIdDays: settings[RETENTION_KEYS.travellerIds] ?? "",
    enquiryDays: settings[RETENTION_KEYS.enquiries] ?? "",
    approved: saved("approved") === "yes" || process.env.LEGAL_PAGES_APPROVED === "yes",
  };
  const hasGstin = !!(legalValues.gstin || legalEnv.gstin);

  const groups: { title: string; icon: React.ReactNode; vars: { k: string; ok: boolean; note?: string }[] }[] = [
    {
      title: "Core",
      icon: <Webhook className="h-4 w-4" />,
      vars: [
        { k: dbKey, ok: set(dbKey), note: sqlite ? "SQLite (local)" : "External database" },
        { k: "APP_URL", ok: set("APP_URL"), note: appUrlHttps ? "HTTPS" : "Not HTTPS" },
        { k: "AUTH_SECRET", ok: secretOk, note: secretOk ? "Strong" : "Missing or default" },
        { k: "DATA_ENCRYPTION_KEY", ok: set("DATA_ENCRYPTION_KEY"), note: set("DATA_ENCRYPTION_KEY") ? "Locks passport details" : "Not set; AUTH_SECRET is used" },
      ],
    },
    {
      title: "TripJack (one key for everything)",
      icon: <Plane className="h-4 w-4" />,
      vars: [
        { k: "SUPPLIER_MODE", ok: process.env.SUPPLIER_MODE === "tripjack", note: process.env.SUPPLIER_MODE === "tripjack" ? "tripjack" : "sandbox" },
        { k: "TRIPJACK_API_KEY", ok: set("TRIPJACK_API_KEY"), note: "Flights, hotels, cabs and TripSafe" },
        { k: "TRIPJACK_BASE_URL", ok: set("TRIPJACK_BASE_URL"), note: tjTest ? "Test environment (flights & TripSafe)" : "Production (flights & TripSafe)" },
        { k: "TRIPJACK_PAY_USER_ID", ok: payUser, note: "Wallet user that pays for cabs and TripSafe" },
      ],
    },
    {
      title: "TripJack hosts",
      icon: <Car className="h-4 w-4" />,
      vars: [
        { k: "TRIPJACK_HOTEL_BASE_URL", ok: set("TRIPJACK_HOTEL_BASE_URL"), note: hotelTest("TRIPJACK_HOTEL_BASE_URL") ? "Test environment" : "Production" },
        { k: "TRIPJACK_HOTEL_BOOKER_URL", ok: set("TRIPJACK_HOTEL_BOOKER_URL"), note: hotelTest("TRIPJACK_HOTEL_BOOKER_URL") ? "Test environment" : "Production" },
        { k: "TRIPJACK_CABS_BASE_URL", ok: set("TRIPJACK_CABS_BASE_URL"), note: cabsTest ? "Test environment" : "Production" },
      ],
    },
    {
      title: "PhonePe",
      icon: <CreditCard className="h-4 w-4" />,
      vars: [
        { k: "PAYMENT_MODE", ok: ["phonepe", "razorpay"].includes(process.env.PAYMENT_MODE ?? ""), note: process.env.PAYMENT_MODE || "sandbox" },
        { k: "PHONEPE_ENV", ok: set("PHONEPE_ENV"), note: set("PHONEPE_ENV") ? (ppTest ? "Test" : "Live") : undefined },
        { k: "PHONEPE_CLIENT_ID", ok: set("PHONEPE_CLIENT_ID") },
        { k: "PHONEPE_CLIENT_VERSION", ok: set("PHONEPE_CLIENT_VERSION") },
        { k: "PHONEPE_CLIENT_SECRET", ok: set("PHONEPE_CLIENT_SECRET") },
        { k: "PHONEPE_WEBHOOK_USERNAME", ok: ppHook, note: "With the password: lets PhonePe confirm payments and refunds by itself" },
      ],
    },
    {
      title: "Razorpay",
      icon: <CreditCard className="h-4 w-4" />,
      vars: [
        { k: "RAZORPAY_KEY_ID", ok: set("RAZORPAY_KEY_ID"), note: set("RAZORPAY_KEY_ID") ? (rzTest ? "Test key (rzp_test_)" : "Live key") : undefined },
        { k: "RAZORPAY_KEY_SECRET", ok: set("RAZORPAY_KEY_SECRET") },
        { k: "RAZORPAY_WEBHOOK_SECRET", ok: set("RAZORPAY_WEBHOOK_SECRET"), note: "Lets Razorpay confirm payments if the shopper closes the page" },
      ],
    },
    {
      title: "Email",
      icon: <Mail className="h-4 w-4" />,
      vars: [
        { k: "SMTP_URL", ok: smtp, note: smtp ? "Booking and password emails are on" : "No emails are sent until this is set" },
        { k: "MAIL_FROM", ok: set("MAIL_FROM"), note: set("MAIL_FROM") ? undefined : "Sends as no-reply@maxtravel.in" },
        { k: "ALERT_EMAIL", ok: set("ALERT_EMAIL"), note: set("ALERT_EMAIL") ? undefined : "Alerts go to the support email" },
      ],
    },
  ];

  const checklist = [
    { t: "TripJack live API key added and SUPPLIER_MODE=tripjack", ok: supplier === "TRIPJACK" },
    { t: "TripJack base URL points to production", ok: supplier === "TRIPJACK" && !tjTest },
    { t: "Hotel and cab hosts point to production", ok: productIsLive("HOTEL") && productIsLive("CAB") },
    { t: "TripJack wallet user set for cabs and TripSafe", ok: payUser },
    ...(onPhonepe
      ? [
          { t: "PhonePe keys saved and chosen for payments", ok: payment === "PHONEPE" },
          { t: "PhonePe set to live, with the live keys", ok: payment === "PHONEPE" && !ppTest },
          { t: "PhonePe webhook created, with its username and password saved below", ok: payment === "PHONEPE" && ppHook },
        ]
      : [
          { t: "Razorpay keys configured, PAYMENT_MODE=razorpay", ok: payment === "RAZORPAY" },
          { t: "Razorpay live key (not rzp_test_)", ok: payment === "RAZORPAY" && !rzTest },
          { t: "Razorpay webhook added with RAZORPAY_WEBHOOK_SECRET", ok: payment === "RAZORPAY" && set("RAZORPAY_WEBHOOK_SECRET") },
        ]),
    { t: "APP_URL is your public https:// domain", ok: appUrlHttps },
    { t: "AUTH_SECRET is a long random value (not the dev default)", ok: secretOk },
    { t: "Production database (PostgreSQL) instead of local SQLite", ok: !sqlite },
    { t: "Seeded demo accounts removed or passwords changed", ok: null },
    { t: "Support phone & email set below", ok: !!settings["brand.supportPhone"] && !!settings["brand.supportEmail"] },
    { t: "Email (SMTP_URL) set so customers get tickets and receipts", ok: smtp },
    { t: "Company name and GSTIN added below, so invoices print as GST tax invoices", ok: hasGstin && !!(legalValues.legalName || legalEnv.legalName) },
    { t: "Grievance officer named below", ok: !!(legalValues.grievanceName || legalEnv.grievanceName) },
    { t: "How long to keep passport details and enquiries decided below", ok: !!legalValues.travellerIdDays && !!legalValues.enquiryDays },
    { t: "Policy pages reviewed and marked approved below", ok: legalValues.approved },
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
          extra="Flights, hotels, cabs and TripSafe insurance all use the one TripJack key and switch together."
        />
        <ModeCard
          icon={<CreditCard className="h-5 w-5" />}
          title={`Payments · ${onPhonepe ? "PhonePe" : gatewayName(payment)}`}
          live={payment !== "MOCK"}
          liveText={payment === "UNAVAILABLE" ? "Payments are off: the keys are missing or can't be read" : payment === "PAYGLOCAL" ? "PayGlocal" : payment === "PHONEPE" ? (ppTest ? "PhonePe · test mode, no real money" : "PhonePe · live") : rzTest ? "Razorpay · test mode, no real money" : "Razorpay · live"}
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

          <Panel title="PhonePe webhook" sub="In the PhonePe Business Dashboard open Developer Settings > Webhook > Create Webhook. Choose SHA, paste this URL, pick a username and password, and save the same two below under API keys. Do it once with Test Mode on for testing and once with it off for live.">
            <div className="flex flex-col gap-2 rounded-xl border border-ink-100 p-3 sm:flex-row sm:items-center">
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-ink-500">Webhook URL</p>
                <p className="break-all font-mono text-sm text-ink-900">{`${base}/api/webhooks/phonepe`}</p>
              </div>
              <CopyButton text={`${base}/api/webhooks/phonepe`} label="Copy" toastText="URL copied" />
            </div>
            <p className="mt-3 text-xs text-ink-500">Events: checkout.order.completed, checkout.order.failed, pg.refund.completed and pg.refund.failed.</p>
          </Panel>

          <Panel title="Razorpay webhook" sub="In the Razorpay Dashboard, add a webhook with this URL, the events payment.captured, payment.failed and order.paid, and a secret that you also put in RAZORPAY_WEBHOOK_SECRET.">
            <div className="space-y-3">
              {[
                { label: "Webhook URL", url: `${base}/api/payments/webhook` },
                { label: "Also works (the address the old app used)", url: `${base}/api/webhooks/razorpay` },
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

          <Panel title="API keys" sub="Payment and TripJack keys. Saved secrets are encrypted and shown only as their last four characters. An empty field uses extra.env on the server.">
            <ApiKeysForm keys={keys} canEdit={!keysLocked} lockedReason={keysLocked} notice={modeProblem(payment) ?? closedNotice()} inUse={inUseText()} />
            {audit.length > 0 && (
              <div className="mt-5 border-t border-ink-100 pt-4">
                <p className="text-xs font-bold uppercase tracking-[0.14em] text-ink-400">Recent changes</p>
                <ul className="mt-2 space-y-1.5 text-xs text-ink-600">
                  {audit.map((a) => (
                    <li key={a.id}>
                      <span className="font-semibold text-ink-800">{fmtDateTime(a.at)}</span> · {a.actorEmail} · {a.action === "api-keys" ? a.detail : a.action === "test-phonepe" ? `PhonePe test ${a.detail}` : a.action === "test-razorpay" ? `Razorpay test ${a.detail}` : a.action === "test-tripjack" ? `TripJack test ${a.detail}` : a.detail}
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </Panel>

          <Panel title="Support contact" sub="Shown to customers on the site, invoices and abandoned-cart messages.">
            <BrandForm phone={settings["brand.supportPhone"]} email={settings["brand.supportEmail"]} />
          </Panel>

          <Panel title="Company and legal details" sub="Printed on invoices, the site footer and the policy pages. Anything left empty falls back to extra.env on the server.">
            <LegalForm values={legalValues} fromEnv={legalEnv} />
          </Panel>

          <Panel title="Test email" sub={smtp ? "Sends one email to your admin address through the mail server in SMTP_URL." : "SMTP_URL isn't set on the server, so the site can't send emails yet."}>
            <TestEmailButton disabled={!smtp} />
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
