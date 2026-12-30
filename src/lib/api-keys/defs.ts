// The payment (PhonePe, Razorpay), TripJack and chat AI settings that can be entered in admin Settings > API keys instead of
// extra.env. A value saved there wins; an empty one falls back to the server's environment.

export type KeyGroup = "payments" | "phonepe" | "razorpay" | "tripjack" | "chat";
export interface KeyDef {
  name: string; // the environment variable it stands in for
  group: KeyGroup;
  label: string;
  hint?: string;
  secret?: boolean;
  kind: "text" | "url" | "select";
  options?: [string, string][];
  placeholder?: string;
}

export const KEY_DEFS: KeyDef[] = [
  { name: "PAYMENT_MODE", group: "payments", label: "Take payments with", kind: "select", options: [["phonepe", "PhonePe"], ["razorpay", "Razorpay"], ["mock", "Sandbox page (no money moves)"]], hint: "Fill in that provider's keys below and save both together. Keep the other provider's keys: refunds of its payments still need them." },
  { name: "PHONEPE_ENV", group: "phonepe", label: "Test or live", kind: "select", options: [["sandbox", "Test (sandbox, no real money)"], ["production", "Live (real money)"]], hint: "Must match the keys: PhonePe gives separate ones for Test Mode." },
  { name: "PHONEPE_CLIENT_ID", group: "phonepe", label: "Client id", kind: "text", hint: "PhonePe Business Dashboard > Developer Settings." },
  { name: "PHONEPE_CLIENT_VERSION", group: "phonepe", label: "Client version", kind: "text", placeholder: "1", hint: "Shown next to the client id." },
  { name: "PHONEPE_CLIENT_SECRET", group: "phonepe", label: "Client secret", kind: "text", secret: true },
  { name: "PHONEPE_WEBHOOK_USERNAME", group: "phonepe", label: "Webhook username", kind: "text", hint: "The username you typed when creating the webhook in the PhonePe dashboard." },
  { name: "PHONEPE_WEBHOOK_PASSWORD", group: "phonepe", label: "Webhook password", kind: "text", secret: true },
  { name: "RAZORPAY_KEY_ID", group: "razorpay", label: "Key id", kind: "text", placeholder: "rzp_test_… or rzp_live_…", hint: "A rzp_test_ key is test mode, a rzp_live_ key takes real money." },
  { name: "RAZORPAY_KEY_SECRET", group: "razorpay", label: "Key secret", kind: "text", secret: true },
  { name: "RAZORPAY_WEBHOOK_SECRET", group: "razorpay", label: "Webhook secret", kind: "text", secret: true, hint: "The secret you typed when adding the webhook in the Razorpay Dashboard." },
  { name: "SUPPLIER_MODE", group: "tripjack", label: "Flights, hotels, cabs and TripSafe", kind: "select", options: [["tripjack", "TripJack"], ["mock", "Sandbox data (no real bookings)"]], hint: "TripJack needs the API key below." },
  { name: "TRIPJACK_API_KEY", group: "tripjack", label: "API key", kind: "text", secret: true, hint: "One key for flights, hotels, cabs and TripSafe." },
  { name: "TRIPJACK_PAY_USER_ID", group: "tripjack", label: "Wallet user id", kind: "text", hint: "The TripJack user whose wallet pays for cabs and TripSafe." },
  { name: "TRIPJACK_BASE_URL", group: "tripjack", label: "Flights and TripSafe server", kind: "url", placeholder: "https://apitest.tripjack.com" },
  { name: "TRIPJACK_HOTEL_BASE_URL", group: "tripjack", label: "Hotel search server", kind: "url", placeholder: "https://apitest-hms.tripjack.com" },
  { name: "TRIPJACK_HOTEL_BOOKER_URL", group: "tripjack", label: "Hotel booking server", kind: "url", placeholder: "https://apitest-hotel-booker.tripjack.com" },
  { name: "TRIPJACK_CABS_BASE_URL", group: "tripjack", label: "Cabs server", kind: "url", placeholder: "https://apitest-cabs.tripjack.com" },
  { name: "ANTHROPIC_API_KEY", group: "chat", label: "Claude API key", kind: "text", secret: true, placeholder: "sk-ant-…" },
];

export const KEY_NAMES = KEY_DEFS.map((d) => d.name);
export const settingKey = (name: string) => `apikey.${name}`;

/** The TripJack servers. The API key is sent to them, so only TripJack's own hosts are accepted. */
export function tripjackUrlOk(v: string) {
  try {
    const u = new URL(v);
    const h = u.hostname.toLowerCase();
    return u.protocol === "https:" && !u.username && !u.password && (h === "tripjack.com" || h.endsWith(".tripjack.com"));
  } catch {
    return false;
  }
}

/** Shows only the last four characters of a secret. */
export const mask = (v: string) => (v.length <= 4 ? "••••" : `••••••••${v.slice(-4)}`);

export type KeyInput = Record<string, { value?: string; clear?: boolean }>;

/** Checks the form: returns the values to save (null = remove the saved value) or field errors. */
export function checkKeys(input: KeyInput): { ok: true; changes: Record<string, string | null> } | { ok: false; errors: Record<string, string> } {
  const changes: Record<string, string | null> = {};
  const errors: Record<string, string> = {};
  for (const d of KEY_DEFS) {
    const f = input[d.name];
    if (!f) continue;
    if (f.clear) {
      changes[d.name] = null;
      continue;
    }
    const v = (f.value ?? "").trim();
    // A blank secret box means "keep what's saved"; a blank plain field means "use extra.env".
    if (!v) {
      if (!d.secret) changes[d.name] = null;
      continue;
    }
    if (/\s/.test(v) || v.length > 500) {
      errors[d.name] = "Paste the value without spaces";
      continue;
    }
    if (d.kind === "select" && !d.options!.some(([o]) => o === v)) errors[d.name] = "Pick one of the options";
    else if (d.kind === "url" && !tripjackUrlOk(v)) errors[d.name] = "Use an https:// address on tripjack.com";
    else if (d.name === "RAZORPAY_KEY_ID" && !/^rzp_(test|live)_[A-Za-z0-9]{6,}$/.test(v)) errors[d.name] = "A Razorpay key id starts with rzp_test_ or rzp_live_";
    else if (d.name === "PHONEPE_CLIENT_VERSION" && !/^\d{1,6}$/.test(v)) errors[d.name] = "The client version is a number, such as 1";
    else if (d.name === "ANTHROPIC_API_KEY" && !/^sk-ant-(?!admin)[\w-]{20,}$/.test(v)) errors[d.name] = "A Claude API key starts with sk-ant-";
    else changes[d.name] = d.kind === "url" ? v.replace(/\/+$/, "") : v;
  }
  if (Object.keys(errors).length) return { ok: false, errors };
  return { ok: true, changes };
}
