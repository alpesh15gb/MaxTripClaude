"use server";
import { db } from "@/lib/db";
import { adminTwoStepOn } from "@/lib/auth";
import { checkKeys, KEY_DEFS, type KeyInput } from "@/lib/api-keys/defs";
import { openKey, saveKeys, settingsWith } from "@/lib/api-keys/runtime";
import { closedNotice, inUseText, modeProblem, paymentMode, paymentModeOf } from "@/lib/payments/real-money";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";
import type { FormState } from "./settings";

/** Only an admin who signed in with the phone code may see tests or change keys. */
async function assertKeysAdmin() {
  const u = await assertAdmin();
  if (!adminTwoStepOn()) throw new Error("Turn the admin phone code back on (ADMIN_2FA) before changing API keys.");
  const row = await db.user.findUnique({ where: { id: u.id }, select: { totpEnabledAt: true, email: true } });
  if (!row?.totpEnabledAt) throw new Error("Set up the admin phone code first, then sign in again to change API keys.");
  return { id: u.id, email: row.email };
}

export async function saveApiKeysAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await assertKeysAdmin();
    const input: KeyInput = {};
    for (const d of KEY_DEFS) {
      // A field the form didn't send is left as it is. Only an empty one goes back to the server's own value.
      if (!fd.has(d.name) && !fd.has(`${d.name}__clear`)) continue;
      const value = fd.get(d.name);
      input[d.name] = { value: typeof value === "string" ? value : undefined, clear: fd.get(`${d.name}__clear`) === "on" };
    }
    const r = checkKeys(input);
    if (!r.ok) return { ok: false, errors: r.errors };
    // Only write what actually changed, so the log shows real changes.
    const existing = new Map((await db.setting.findMany({ where: { key: { startsWith: "apikey." } } })).map((s) => [s.key.slice(7), s.value]));
    const changes: Record<string, string | null> = {};
    for (const [name, v] of Object.entries(r.changes)) {
      const had = existing.get(name);
      let current: string | undefined;
      try {
        current = had === undefined ? undefined : openKey(had);
      } catch {
        current = undefined;
      }
      if (v === null ? had !== undefined : current !== v) changes[name] = v;
    }
    if (!Object.keys(changes).length) return { ok: true, message: "Nothing changed." };
    // Test payments beside real TripJack bookings would give trips away, and the other way round would
    // sell trips that don't exist. That pair is never saved.
    const after = settingsWith(changes);
    const mode = paymentModeOf(after);
    const problem = modeProblem(mode, after);
    if (problem && mode !== "UNAVAILABLE") return { ok: false, message: `Not saved. ${problem} Fill in both sides and press Save once: live payment keys with TripJack's live server addresses, or test payments with TripJack's test servers.` };
    const detail = Object.entries(changes).map(([n, v]) => `${n} ${v === null ? "cleared (extra.env applies)" : "set"}`).join(", ");
    await saveKeys(changes, { actorId: actor.id, actorEmail: actor.email, action: "api-keys", detail });
    refreshAdmin("/admin/settings");
    const note = problem ?? closedNotice(after);
    return { ok: true, message: note ? `Saved. ${note}` : `API keys saved and in use now. ${inUseText()} Use Test connection to check the keys.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function testRazorpayAction(_p: FormState, _fd: FormData): Promise<FormState> {
  try {
    const actor = await assertKeysAdmin();
    const { razorpayConfig } = await import("@/lib/payments/razorpay");
    const c = razorpayConfig();
    if (!c.keyId || !c.keySecret) return { ok: false, message: "Save the Razorpay key id and key secret first." };
    const res = await fetch("https://api.razorpay.com/v1/orders?count=1", {
      headers: { Authorization: `Basic ${Buffer.from(`${c.keyId}:${c.keySecret}`).toString("base64")}` },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(15_000),
    });
    const ok = res.ok;
    await db.adminAudit.create({ data: { actorId: actor.id, actorEmail: actor.email, action: "test-razorpay", detail: ok ? "connected" : `failed (HTTP ${res.status})` } });
    if (ok) return { ok: true, message: `Razorpay accepted the keys (${c.keyId.startsWith("rzp_live_") ? "live" : "test"} mode).` };
    return { ok: false, message: res.status === 401 ? "Razorpay refused the key id or key secret. Check both and save again." : `Razorpay answered with an error (HTTP ${res.status}).` };
  } catch (e) {
    return { ok: false, message: `Couldn't reach Razorpay: ${errMsg(e)}` };
  }
}

export async function testPhonepeAction(_p: FormState, _fd: FormData): Promise<FormState> {
  try {
    const actor = await assertKeysAdmin();
    const { checkPhonepeKeys, phonepeConfig } = await import("@/lib/payments/phonepe");
    const c = phonepeConfig();
    if (!c.env || !c.clientId || !c.clientVersion || !c.clientSecret) return { ok: false, message: "Save test or live, the client id, the client version and the client secret first." };
    const failed = await checkPhonepeKeys().then(() => null, (e: Error) => e.message);
    await db.adminAudit.create({ data: { actorId: actor.id, actorEmail: actor.email, action: "test-phonepe", detail: failed ? "failed" : "connected" } });
    if (failed) return { ok: false, message: `${failed}. Check that the keys belong to ${c.env === "production" ? "live, not Test Mode" : "Test Mode"} and save again.` };
    const hook = c.webhookUser && c.webhookPassword ? "" : " The webhook username and password aren't saved yet.";
    if (paymentMode() !== "PHONEPE") return { ok: false, message: `PhonePe accepted the keys (${c.env === "production" ? "live" : "test"} mode), but it isn't in use. ${inUseText()} Choose PhonePe under "Take payments with" and press Save API keys.${hook}` };
    return { ok: true, message: `PhonePe accepted the keys (${c.env === "production" ? "live" : "test"} mode).${hook}` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function testTripjackAction(_p: FormState, _fd: FormData): Promise<FormState> {
  try {
    const actor = await assertKeysAdmin();
    if (!process.env.TRIPJACK_API_KEY) return { ok: false, message: "Save the TripJack API key first." };
    const { tripjackFlights } = await import("@/lib/providers/tripjack/flights");
    const date = new Date(Date.now() + 21 * 86400_000).toISOString().slice(0, 10);
    const started = Date.now();
    try {
      const r = await tripjackFlights.search({ from: "HYD", to: "DEL", date, pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" });
      const secs = ((Date.now() - started) / 1000).toFixed(1);
      await db.adminAudit.create({ data: { actorId: actor.id, actorEmail: actor.email, action: "test-tripjack", detail: "connected" } });
      return { ok: true, message: `TripJack answered a Hyderabad to Delhi search in ${secs}s with ${r.onward.length} flights.` };
    } catch (e) {
      await db.adminAudit.create({ data: { actorId: actor.id, actorEmail: actor.email, action: "test-tripjack", detail: "failed" } });
      return { ok: false, message: `TripJack refused or failed: ${errMsg(e)}` };
    }
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

/** The chat's Claude key has its own form (Settings > Chat), so payment settings can't hold it up. */
export async function saveChatKeyAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    const actor = await assertKeysAdmin();
    const name = "ANTHROPIC_API_KEY";
    const clear = fd.get("clear") === "on";
    const r = checkKeys({ [name]: { value: String(fd.get(name) ?? ""), clear } });
    if (!r.ok) return { ok: false, errors: r.errors };
    if (!(name in r.changes)) return { ok: false, errors: { [name]: "Paste the key first" } };
    await saveKeys(r.changes, { actorId: actor.id, actorEmail: actor.email, action: "api-keys", detail: `${name} ${clear ? "cleared" : "set"}` });
    refreshAdmin("/admin/settings");
    return { ok: true, message: clear ? "Key removed. The chat uses its prepared answers." : "Key saved. Press Test to check it." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}
