import { SalesForm } from "@/components/admin/sales-form";
import { offlineReason, REQUEST_ONLY, SALE_PRODUCTS, saleKey } from "@/lib/booking/sales";
import { Building2, Check, CircleAlert, CreditCard, Gauge, Headset, History, Mail, MessageCircle, Plane, Server, X, Store } from "lucide-react";
import { supplierMode } from "@/lib/providers";
import { modeProblem, paymentMode } from "@/lib/payments";
import { closedNotice, productIsLive, testPayment, inUseText } from "@/lib/payments/real-money";
import { razorpayTestMode } from "@/lib/payments/razorpay";
import { tripjackPayUserId } from "@/lib/providers/tripjack/account";
import { getSettings } from "@/lib/pricing";
import { appUrl } from "@/lib/admin/recovery";
import { PRODUCTS, PRODUCT_LABEL } from "@/lib/admin/constants";
import { mailHealth } from "@/lib/email";
import { cn, fmtDateTime, timeAgo } from "@/lib/format";
import { BrandForm } from "@/components/admin/brand-form";
import { LegalForm } from "@/components/admin/legal-form";
import { TestEmailButton } from "@/components/admin/test-email-button";
import { SectionLink, Sections } from "@/components/admin/sections";
import { LEGAL_KEYS } from "@/lib/legal/seller";
import { RETENTION_KEYS } from "@/lib/legal/retention-days";
import { ApiKeysForm, type CardStatus } from "@/components/admin/api-keys-form";
import { ChatSettingsForm } from "@/components/admin/chat-settings";
import { aiHealth, aiUsedToday } from "@/lib/livechat/ai";
import { pushDeviceCount } from "@/lib/livechat/push";
import { chatSettings } from "@/lib/livechat/settings";
import { keyStatus } from "@/lib/api-keys/runtime";
import { adminTwoStepOn, currentUser, requireAdmin } from "@/lib/auth";
import { db } from "@/lib/db";
import { PageHeader, Panel } from "@/components/admin/ui";
import { Alert, Badge } from "@/components/ui";

export const metadata = { title: "Settings" };

const set = (k: string) => !!process.env[k]?.trim();

export default async function SettingsPage({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  await requireAdmin();
  const sp = await searchParams;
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
  const audit = await db.adminAudit.findMany({ where: { action: { not: "refund" } }, orderBy: { at: "desc" }, take: 40 }).catch(() => []);
  const [chatDevices, chatUsed] = await Promise.all([pushDeviceCount(), aiUsedToday()]);
  const supplier = supplierMode();
  const payment = paymentMode();
  const base = appUrl();
  const tjTest = /apitest|uat|sandbox/i.test(process.env.TRIPJACK_BASE_URL || "apitest");
  const rzTest = razorpayTestMode();
  const ppTest = testPayment("PHONEPE");
  const ppHook = set("PHONEPE_WEBHOOK_USERNAME") && set("PHONEPE_WEBHOOK_PASSWORD");
  const onPhonepe = process.env.PAYMENT_MODE?.trim().toLowerCase() === "phonepe";
  const onRazorpay = process.env.PAYMENT_MODE?.trim().toLowerCase() === "razorpay";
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

  const groups: { title: string; vars: { k: string; ok: boolean; note?: string }[] }[] = [
    {
      title: "Core",
      vars: [
        { k: dbKey, ok: set(dbKey), note: sqlite ? "SQLite (local)" : "External database" },
        { k: "APP_URL", ok: set("APP_URL"), note: appUrlHttps ? "HTTPS" : "Not HTTPS" },
        { k: "AUTH_SECRET", ok: secretOk, note: secretOk ? "Strong" : "Missing or default" },
        { k: "DATA_ENCRYPTION_KEY", ok: set("DATA_ENCRYPTION_KEY"), note: set("DATA_ENCRYPTION_KEY") ? "Locks passport details" : "Not set; AUTH_SECRET is used" },
      ],
    },
    {
      title: "TripJack (one key for everything)",
      vars: [
        { k: "SUPPLIER_MODE", ok: process.env.SUPPLIER_MODE === "tripjack", note: process.env.SUPPLIER_MODE === "tripjack" ? "tripjack" : "sandbox" },
        { k: "TRIPJACK_API_KEY", ok: set("TRIPJACK_API_KEY"), note: "Flights, hotels, cabs and TripSafe" },
        { k: "TRIPJACK_BASE_URL", ok: set("TRIPJACK_BASE_URL"), note: tjTest ? "Test environment (flights & TripSafe)" : "Production (flights & TripSafe)" },
        { k: "TRIPJACK_PAY_USER_ID", ok: payUser, note: "Wallet user that pays for cabs and TripSafe" },
      ],
    },
    {
      title: "TripJack hosts",
      vars: [
        { k: "TRIPJACK_HOTEL_BASE_URL", ok: set("TRIPJACK_HOTEL_BASE_URL"), note: hotelTest("TRIPJACK_HOTEL_BASE_URL") ? "Test environment" : "Production" },
        { k: "TRIPJACK_HOTEL_BOOKER_URL", ok: set("TRIPJACK_HOTEL_BOOKER_URL"), note: hotelTest("TRIPJACK_HOTEL_BOOKER_URL") ? "Test environment" : "Production" },
        { k: "TRIPJACK_CABS_BASE_URL", ok: set("TRIPJACK_CABS_BASE_URL"), note: cabsTest ? "Test environment" : "Production" },
      ],
    },
    {
      title: "PhonePe",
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
      vars: [
        { k: "RAZORPAY_KEY_ID", ok: set("RAZORPAY_KEY_ID"), note: set("RAZORPAY_KEY_ID") ? (rzTest ? "Test key (rzp_test_)" : "Live key") : undefined },
        { k: "RAZORPAY_KEY_SECRET", ok: set("RAZORPAY_KEY_SECRET") },
        { k: "RAZORPAY_WEBHOOK_SECRET", ok: set("RAZORPAY_WEBHOOK_SECRET"), note: "Lets Razorpay confirm payments if the shopper closes the page" },
      ],
    },
    {
      title: "Email",
      vars: [
        { k: "SMTP_URL", ok: smtp, note: smtp ? "Booking and password emails are on" : "No emails are sent until this is set" },
        { k: "MAIL_FROM", ok: set("MAIL_FROM"), note: set("MAIL_FROM") ? undefined : "Sends as no-reply@maxtravel.in" },
        { k: "ALERT_EMAIL", ok: set("ALERT_EMAIL"), note: set("ALERT_EMAIL") ? undefined : "Alerts go to the support email" },
      ],
    },
  ];

  // What still needs doing before the site can sell for real, most important first. `to` is where it is done.
  const checklist: { t: string; ok: boolean | null; to: string; server?: string }[] = [
    { t: "Switch trips from sample data to TripJack", ok: supplier === "TRIPJACK", to: "connections" },
    { t: "Enter TripJack's live address for flights and insurance", ok: supplier === "TRIPJACK" && !tjTest, to: "connections" },
    { t: "Enter TripJack's live addresses for hotels and cabs", ok: productIsLive("HOTEL") && productIsLive("CAB"), to: "connections" },
    { t: "Enter the TripJack wallet user that pays for cabs and insurance", ok: payUser, to: "connections" },
    ...(onPhonepe
      ? [
          { t: "Save the PhonePe keys", ok: payment === "PHONEPE", to: "connections" },
          { t: "Switch PhonePe to live, with the live keys", ok: payment === "PHONEPE" && !ppTest, to: "connections" },
          { t: "Create the PhonePe webhook and save its username and password", ok: payment === "PHONEPE" && ppHook, to: "connections" },
        ]
      : [
          { t: "Choose a payment provider and save its keys", ok: payment === "RAZORPAY", to: "connections" },
          { t: "Use a live Razorpay key, not a test one", ok: payment === "RAZORPAY" && !rzTest, to: "connections" },
          { t: "Add the Razorpay webhook and save its secret", ok: payment === "RAZORPAY" && set("RAZORPAY_WEBHOOK_SECRET"), to: "connections" },
        ]),
    { t: "Set the site's public https:// address", ok: appUrlHttps, to: "server", server: "APP_URL" },
    { t: "Set a long, random sign-in secret", ok: secretOk, to: "server", server: "AUTH_SECRET" },
    { t: "Use a PostgreSQL database instead of the local file", ok: !sqlite, to: "server", server: dbKey },
    { t: "Set up email, so customers get tickets and receipts", ok: smtp, to: "contact", server: "SMTP_URL" },
    { t: "Add the support phone and email", ok: !!settings["brand.supportPhone"] && !!settings["brand.supportEmail"], to: "contact" },
    { t: "Add the company name and GSTIN, so invoices print as GST tax invoices", ok: hasGstin && !!(legalValues.legalName || legalEnv.legalName), to: "company" },
    { t: "Name a grievance officer", ok: !!(legalValues.grievanceName || legalEnv.grievanceName), to: "company" },
    { t: "Decide how long to keep passport details and enquiries", ok: !!legalValues.travellerIdDays && !!legalValues.enquiryDays, to: "company" },
    { t: "Review the policy pages and mark them approved", ok: legalValues.approved, to: "company" },
  ];
  const todo = checklist.filter((c) => !c.ok);
  const done = checklist.filter((c) => c.ok);

  // "Live" only for real money and real trips. Working test keys are still a test.
  const gateway = (on: boolean, ready: boolean, test: boolean): CardStatus =>
    on ? (ready ? (test ? { text: "In use, test mode", tone: "attention" } : { text: "In use, live", tone: "positive" }) : { text: "Keys missing", tone: "negative" }) : { text: ready ? "Keys saved, not in use" : "Not in use", tone: "neutral" };
  const services = PRODUCTS.map((p) => ({ label: PRODUCT_LABEL[p], live: productIsLive(p) }));
  const allLive = services.every((s) => s.live);
  const tripjack: CardStatus =
    supplier !== "TRIPJACK" ? { text: "Sample data", tone: "attention" } : allLive ? { text: "Live", tone: "positive" } : services.some((s) => s.live) ? { text: "Partly live", tone: "attention" } : { text: "Test mode", tone: "attention" };
  const payStatus: CardStatus = payment === "UNAVAILABLE" ? { text: "Off", tone: "negative" } : testPayment(payment) ? { text: payment === "MOCK" ? "Sandbox" : "Test mode", tone: "attention" } : { text: "Live", tone: "positive" };
  const mailStatus: CardStatus = !smtp ? { text: "Off", tone: "negative" } : mailHealth.failedAt ? { text: "Last one failed", tone: "negative" } : { text: "On", tone: "positive" };
  const testNames = services.filter((s) => !s.live).map((s) => s.label.toLowerCase());
  const notice = modeProblem(payment) ?? closedNotice();

  const overview = (
    <div className="space-y-5">
      {notice && <Alert tone="warning">{notice}</Alert>}
      <div className="grid gap-4 md:grid-cols-3">
        <StatusCard icon={<CreditCard className="h-5 w-5" />} title="Payments" status={payStatus} to="connections" link="Change payments">
          {inUseText()}
        </StatusCard>
        <StatusCard icon={<Plane className="h-5 w-5" />} title="Trips" status={tripjack} to="connections" link="Change TripJack">
          {supplier !== "TRIPJACK" ? "Customers see sample trips. No real tickets are issued." : allLive ? "Flights, hotels, cabs and insurance come from TripJack's live servers." : `Still on TripJack's test servers: ${testNames.join(", ")}.`}
        </StatusCard>
        <StatusCard icon={<Mail className="h-5 w-5" />} title="Email" status={mailStatus} to="contact" link="Check email">
          {!smtp ? "The site can't send tickets, receipts or password emails yet." : mailHealth.failedAt ? `The last email failed ${timeAgo(mailHealth.failedAt)}.` : "Booking and password emails are switched on."}
        </StatusCard>
      </div>

      <Panel title={todo.length ? `${todo.length} thing${todo.length === 1 ? "" : "s"} left to set up` : "Everything is set up"} sub={`${done.length} of ${checklist.length} done`}>
        {todo.length > 0 && (
          <ul className="divide-y divide-ink-100 border-t border-ink-100">
            {todo.map((c) => (
              <li key={c.t} className="flex items-center gap-4 py-3">
                <span className="min-w-0 flex-1 text-sm text-ink-800">
                  {c.t}
                  {c.server && <span className="block text-xs text-ink-500">Set {c.server} in extra.env on the server.</span>}
                </span>
                <SectionLink to={c.to}>{c.server ? "Details" : "Set up"}</SectionLink>
              </li>
            ))}
          </ul>
        )}
        {done.length > 0 && (
          <details className="border-t border-ink-100 pt-3.5">
            <summary className="cursor-pointer text-sm font-semibold text-ink-600">Show the {done.length} finished</summary>
            <ul className="mt-3 space-y-2">
              {done.map((c) => (
                <li key={c.t} className="flex items-start gap-2 text-sm text-ink-600">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" /> {c.t}
                </li>
              ))}
            </ul>
          </details>
        )}
      </Panel>
      <p className="flex items-start gap-2 text-sm text-ink-600">
        <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-ink-400" /> One thing this page can&apos;t check: that demo accounts were removed or got new passwords.
      </p>
    </div>
  );

  const BLOCKED: Record<string, string> = {
    NO_WALLET_USER: "Takes requests until the TripJack wallet user is entered under Payments & TripJack",
    TEST_SERVER: "Takes requests until its live TripJack address is entered under Payments & TripJack",
  };
  const sales = await Promise.all(
    SALE_PRODUCTS.map(async (p) => {
      const why = await offlineReason(p, { ...settings, [saleKey(p)]: "" });
      return { id: p, label: PRODUCT_LABEL[p], online: settings[saleKey(p)] !== REQUEST_ONLY, blocked: why ? BLOCKED[why] : undefined };
    }),
  );

  const contact = (
    <div className="space-y-5">
      <BrandForm phone={settings["brand.supportPhone"]} email={settings["brand.supportEmail"]} />
      <Panel
        title="Email"
        sub="Tickets, receipts and password emails."
        action={
          <Badge tone={mailStatus.tone} dot>
            {mailStatus.text}
          </Badge>
        }
      >
        {!smtp && <Alert tone="warning">The site can&apos;t send emails yet. Set SMTP_URL in extra.env on the server.</Alert>}
        {smtp && mailHealth.failedAt && (
          <Alert tone="error" title={`The last email failed ${timeAgo(mailHealth.failedAt)}`}>
            {mailHealth.reason}
          </Alert>
        )}
        <ul className="my-4 space-y-1.5 text-sm text-ink-600">
          {!set("MAIL_FROM") && <li>Emails go out as no-reply@maxtravel.in.</li>}
          {!set("ALERT_EMAIL") && <li>Alerts for staff go to the support email.</li>}
        </ul>
        <TestEmailButton disabled={!smtp} />
      </Panel>
    </div>
  );

  const server = (
    <Panel title="Server settings" sub="Whether each setting has a value. The values are never shown here. Change them in extra.env on the server, or under Payments & TripJack where that is possible.">
      <div className="grid gap-x-8 gap-y-6 md:grid-cols-2">
        {groups.map((g) => (
          <div key={g.title}>
            <h3 className="mb-1 text-sm font-bold text-ink-900">{g.title}</h3>
            <ul className="divide-y divide-ink-100">
              {g.vars.map((v) => (
                <li key={v.k} className="flex items-start gap-3 py-2">
                  <span className="min-w-0 flex-1">
                    <span className="block break-all font-mono text-xs font-semibold text-ink-800">{v.k}</span>
                    {v.note && <span className="block text-xs text-ink-500">{v.note}</span>}
                  </span>
                  <span className={cn("inline-flex shrink-0 items-center gap-1 text-xs font-semibold", v.ok ? "text-emerald-700" : "text-ink-500")}>
                    {v.ok ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                    {v.ok ? "Set" : "Not set"}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Panel>
  );

  const changes = (
    <Panel title="Recent changes" sub="The last 40 changes to settings, keys, prices and other records, without refunds. Secrets are never written here.">
      {audit.length ? (
        <ul className="divide-y divide-ink-100">
          {audit.map((a) => (
            <li key={a.id} className="py-3 first:pt-0 last:pb-0">
              <p className="break-words text-sm text-ink-800">{auditText(a)}</p>
              <p className="mt-0.5 text-xs text-ink-500">
                {fmtDateTime(a.at)} · {a.actorEmail}
              </p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-ink-500">No changes yet.</p>
      )}
    </Panel>
  );

  const icon = "h-4 w-4 shrink-0";
  return (
    <div className="animate-fade-up">
      <PageHeader title="Settings" sub="Payments, suppliers, contact details and company information." />
      <Sections
        label="Settings"
        layout="side"
        initial={sp.section}
        sections={[
          { id: "overview", label: "Overview", icon: <Gauge className={icon} />, badge: todo.length > 0 && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-xs font-bold text-amber-800 tabular">{todo.length}</span>, content: overview },
          { id: "sales", label: "Online sales", icon: <Store className={icon} />, content: <SalesForm rows={sales} /> },
          {
            id: "connections",
            label: "Payments & TripJack",
            icon: <CreditCard className={icon} />,
            content: (
              <ApiKeysForm
                keys={keys}
                canEdit={!keysLocked}
                lockedReason={keysLocked}
                notice={notice}
                inUse={inUseText()}
                status={{
                  phonepe: gateway(onPhonepe, ["PHONEPE_ENV", "PHONEPE_CLIENT_ID", "PHONEPE_CLIENT_VERSION", "PHONEPE_CLIENT_SECRET"].every(set) && !(onPhonepe && payment === "UNAVAILABLE"), ppTest),
                  razorpay: gateway(onRazorpay, set("RAZORPAY_KEY_ID") && set("RAZORPAY_KEY_SECRET") && !(onRazorpay && payment === "UNAVAILABLE"), rzTest),
                  tripjack,
                }}
                services={services}
                webhooks={{ phonepe: `${base}/api/webhooks/phonepe`, razorpay: `${base}/api/payments/webhook`, razorpayOld: `${base}/api/webhooks/razorpay`, https: appUrlHttps }}
              />
            ),
          },
          { id: "contact", label: "Contact & email", icon: <Headset className={icon} />, content: contact },
          {
            id: "chat",
            label: "Chat",
            icon: <MessageCircle className={icon} />,
            content: <ChatSettingsForm settings={chatSettings(settings)} apiKey={keys.find((k) => k.name === "ANTHROPIC_API_KEY")!} lockedReason={keysLocked} usedToday={chatUsed} problem={aiHealth.ok === false ? aiHealth.reason : undefined} devices={chatDevices} />,
          },
          { id: "company", label: "Company & legal", icon: <Building2 className={icon} />, content: <LegalForm values={legalValues} fromEnv={legalEnv} /> },
          { id: "server", label: "Server", icon: <Server className={icon} />, content: server },
          { id: "changes", label: "Recent changes", icon: <History className={icon} />, content: changes },
        ]}
      />
    </div>
  );
}

const TESTS: Record<string, string> = { "test-phonepe": "PhonePe connection test", "test-razorpay": "Razorpay connection test", "test-tripjack": "TripJack connection test" };
const auditText = (a: { action: string; detail: string }) => (a.action === "api-keys" ? `API keys: ${a.detail}` : TESTS[a.action] ? `${TESTS[a.action]}: ${a.detail}` : a.detail);

function StatusCard({ icon, title, status, to, link, children }: { icon: React.ReactNode; title: string; status: CardStatus; to: string; link: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col rounded-2xl border border-ink-100 bg-white p-5 shadow-soft">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 text-[15px] font-bold text-ink-900">
          <span className="text-ink-500">{icon}</span>
          {title}
        </h2>
        <Badge tone={status.tone} dot className="whitespace-nowrap">
          {status.text}
        </Badge>
      </div>
      <p className="mb-3 mt-3 flex-1 text-sm text-ink-600">{children}</p>
      <SectionLink to={to} className="self-start">
        {link}
      </SectionLink>
    </section>
  );
}
