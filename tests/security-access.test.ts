import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

// Who may see, change and pay for what: runs the real server actions with a fake cookie jar.
const jar = vi.hoisted(() => new Map<string, string>());
const ip = vi.hoisted(() => ({ value: "" }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string | { name: string }) => void jar.delete(typeof n === "string" ? n : n.name),
  }),
  headers: async () => new Headers(ip.value ? { "x-real-ip": ip.value } : {}),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { SignJWT } from "jose";
import { sandboxPayAction } from "@/app/pay/sandbox/[txn]/actions";
import { canAccessBooking, canEditBooking, currentActor, submitCheckoutAction } from "@/app/actions/booking";
import { logoutAction } from "@/app/actions/auth";
import { loginAction, signupAction } from "@/app/(site)/login/actions";
import { resetPasswordAction, toggleActiveAction } from "@/app/corporate/_actions/employees";
import { createSession, currentUser, hashPassword, requireAdmin, requireCorporate, signInWithPassword, startTwoStep } from "@/lib/auth";
import { createFlightDraft, saveDetails, startCheckout } from "@/lib/booking/service";
import { csvCell } from "@/lib/corporate/data";
import { db } from "@/lib/db";
import { addDays, toDay } from "@/lib/format";
import { mockFlights } from "@/lib/providers/mock/flights";
import { searchedFlights } from "./search-helper";
import { authSecret, deriveKey } from "@/lib/secret";
import { safeNext } from "@/lib/site/safe-next";

const BROWSER_1 = "11111111-1111-4111-8111-111111111111";
const BROWSER_2 = "22222222-2222-4222-8222-222222222222";
const contact = { name: "Ravi Kumar", email: "ravi@example.com", phone: "9876543210" };
const traveller = { type: "ADULT" as const, title: "Mr", firstName: "Ravi", lastName: "Kumar", gender: "M" };
const s = { from: "DEL", to: "BOM", date: toDay(addDays(new Date(), 20)), pax: { adults: 1, children: 0, infants: 0 }, cabin: "ECONOMY" as const };

type U = Awaited<ReturnType<typeof db.user.create>>;
let company = "", other = "";
let boss: U, emp: U, colleague: U, gone: U, outsider: U, admin: U;

async function redirectOf(p: Promise<unknown>) {
  try {
    await p;
    return null;
  } catch (e) {
    const d = (e as { digest?: string }).digest;
    if (!d) throw e;
    return d.split(";")[2];
  }
}
const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
const draft = async (actor: Parameters<typeof createFlightDraft>[0]) => {
  const id = (await searchedFlights(s)).onward[0].fares[0].id;
  const b = await createFlightDraft(actor, s, [id]);
  return saveDetails(b.id, { travellers: [traveller], contact });
};
const corpDraft = (u: U) => draft({ channel: "CORPORATE", companyId: company, userId: u.id, travellerUserId: u.id, sessionId: BROWSER_1 });
const fresh = (id: string) => db.booking.findUniqueOrThrow({ where: { id } });

beforeAll(async () => {
  const mk = (name: string) => db.company.create({ data: { name, contactEmail: "x@x.test", status: "ACTIVE", billingMode: "WALLET", walletBalance: 500000, policy: { create: { maxFlightFare: 90000, approvalMode: "NEVER" } } } });
  company = (await mk("Access Corp")).id;
  other = (await mk("Other Corp")).id;
  const passwordHash = await hashPassword("right-password");
  const user = (email: string, role: string, companyId: string | null, active = true) => db.user.create({ data: { email, name: email.split("@")[0], role, companyId, active, passwordHash } });
  await db.user.deleteMany({ where: { email: { endsWith: "@access.test" } } });
  boss = await user("boss@access.test", "CORP_ADMIN", company);
  emp = await user("emp@access.test", "CORP_TRAVELLER", company);
  colleague = await user("colleague@access.test", "CORP_TRAVELLER", company);
  gone = await user("gone@access.test", "CORP_TRAVELLER", company, false);
  outsider = await user("outsider@access.test", "CORP_ADMIN", other);
  admin = await user("admin@access.test", "ADMIN", null);
});
beforeEach(async () => {
  jar.clear();
  ip.value = "";
  await db.authThrottle.deleteMany();
  await db.company.update({ where: { id: company }, data: { status: "ACTIVE" } });
});

describe("AUTH_SECRET", () => {
  it("is required, long enough, and not a published value in production", () => {
    vi.stubEnv("AUTH_SECRET", "");
    expect(() => authSecret()).toThrow(/not set/);
    vi.stubEnv("AUTH_SECRET", "short");
    expect(() => authSecret()).toThrow(/only 5 characters/);
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_SECRET", "dev-secret-dev-secret-dev-secret-123");
    expect(() => authSecret()).toThrow(/example value/);
    vi.unstubAllEnvs();
  });

  it("gives every purpose its own key", () => {
    const keys = (["session", "two-step", "guest-booking", "sandbox", "otp"] as const).map((k) => Buffer.from(deriveKey(k)).toString("hex"));
    expect(new Set(keys).size).toBe(5);
  });
});

describe("sessions", () => {
  it("rejects a session signed with the old shared key", async () => {
    jar.set("mt_session", await new SignJWT({ uid: admin.id, role: "ADMIN", cv: 0 }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(new TextEncoder().encode(process.env.AUTH_SECRET)));
    expect(await currentUser()).toBeNull();
  });

  it("doesn't let the password-only cookie stand in for a full admin sign-in", async () => {
    await startTwoStep(admin, "code");
    jar.set("mt_session", jar.get("mt_2step")!);
    expect(await redirectOf(requireAdmin())).toBe("/admin/login");
    // Made with the password alone, while two-step was off.
    await createSession(admin);
    expect(await redirectOf(requireAdmin())).toBe("/admin/login");
    await createSession(admin, { mfa: true });
    expect((await requireAdmin()).id).toBe(admin.id);
  });

  it("ends when a travel admin resets the password or switches the account off", async () => {
    await createSession(colleague);
    const stolen = jar.get("mt_session")!;
    expect((await currentUser())?.id).toBe(colleague.id);
    await createSession(boss);
    expect(await resetPasswordAction(undefined, fd({ id: colleague.id }))).toMatchObject({ reset: true });
    jar.set("mt_session", stolen);
    expect(await currentUser()).toBeNull();

    await createSession(await db.user.findUniqueOrThrow({ where: { id: colleague.id } }));
    const second = jar.get("mt_session")!;
    await createSession(boss);
    await redirectOf(toggleActiveAction(fd({ id: colleague.id })));
    await redirectOf(toggleActiveAction(fd({ id: colleague.id }))); // back on: the old session must stay dead
    jar.set("mt_session", second);
    expect(await currentUser()).toBeNull();
  });
});

describe("pending and suspended companies", () => {
  it.each(["PENDING", "SUSPENDED"])("%s: no portal, no company bookings, no company money", async (status) => {
    const b = await corpDraft(emp);
    await createSession(emp);
    jar.set("mt_vid", BROWSER_1);
    expect(await canEditBooking(b)).toBe(true);
    await db.company.update({ where: { id: company }, data: { status } });
    expect(await redirectOf(requireCorporate())).toBe("/corporate/account-status");
    expect(await currentActor()).toMatchObject({ channel: "B2C" });
    expect((await currentActor()).companyId).toBeUndefined();
    expect(await canAccessBooking(b)).toBe(false);
    expect(await canEditBooking(b)).toBe(false);
    await expect(startCheckout(b.id, "http://x")).rejects.toThrow(/isn't active/);
    expect((await db.company.findUniqueOrThrow({ where: { id: company } })).walletBalance).toBe(500000);
  });

  it("sends business accounts to the corporate sign-in, without a session", async () => {
    const r = await loginAction(undefined, fd({ email: emp.email, password: "right-password" }));
    expect(r?.error).toMatch(/corporate login/);
    expect(jar.has("mt_session")).toBe(false);
  });
});

describe("company bookings", () => {
  it("aren't open to the browser that made them once signed out, nor to other companies", async () => {
    const b = await corpDraft(emp);
    jar.set("mt_vid", BROWSER_1);
    expect(await canAccessBooking(b)).toBe(false);
    await createSession(outsider);
    expect(await canAccessBooking(b)).toBe(false);
    await createSession(boss);
    expect(await canAccessBooking(b)).toBe(true);
  });

  const submit = (id: string, travellerUserId: string) => redirectOf(submitCheckoutAction(undefined, fd({ bookingId: id, travellerUserId, payload: JSON.stringify({ travellers: [traveller], contact }), consent: "on" })));

  it("let only admins and approvers choose who travels, from active colleagues", async () => {
    await createSession(emp);
    const mine = await corpDraft(emp);
    const unticked = await submitCheckoutAction(undefined, fd({ bookingId: mine.id, travellerUserId: colleague.id, payload: JSON.stringify({ travellers: [traveller], contact }) }));
    expect(unticked).toMatchObject({ error: expect.stringMatching(/tick the box/) });
    expect(await submit(mine.id, colleague.id)).toBe(`/booking/${mine.id}`);
    expect((await db.booking.findUniqueOrThrow({ where: { id: mine.id } })).consentAt).toBeInstanceOf(Date);
    expect((await fresh(mine.id)).travellerUserId).toBe(emp.id);

    await createSession(boss);
    for (const [pick, want] of [[emp.id, emp.id], [gone.id, boss.id], [outsider.id, boss.id]]) {
      const b = await corpDraft(boss);
      await submit(b.id, pick);
      expect((await fresh(b.id)).travellerUserId).toBe(want);
    }
  });
});

describe("sandbox payments", () => {
  it("give a result token only to whoever may pay for the booking", async () => {
    const b = await draft({ channel: "B2C", sessionId: BROWSER_2 });
    await startCheckout(b.id, "http://x");
    const pay = await db.payment.findFirstOrThrow({ where: { bookingId: b.id } });
    expect(pay.merchantTxnId).toMatch(/^MTX[0-9A-Z]{8,9}[0-9A-F]{16}$/);
    jar.set("mt_vid", "33333333-3333-4333-8333-333333333333");
    expect(await sandboxPayAction(pay.merchantTxnId, "success", "CARD")).toEqual({ error: "We couldn't find this payment." });
    jar.set("mt_vid", BROWSER_2);
    expect((await sandboxPayAction(pay.merchantTxnId, "success", "CARD")).token).toBeTruthy();
  });
});

describe("sign-in and sign-up limits", () => {
  it("counts guesses that arrive together", async () => {
    const tries = await Promise.all(Array.from({ length: 12 }, () => signInWithPassword(emp.email, "wrong")));
    expect(tries.filter((t) => t.error === null).length).toBeLessThanOrEqual(5);
    expect((await signInWithPassword(emp.email, "right-password")).error).toMatch(/wait/);
  });

  it("doesn't let a stranger's guesses lock the owner out", async () => {
    ip.value = "203.0.113.20";
    for (let i = 0; i < 6; i++) await signInWithPassword(boss.email, "wrong");
    expect((await signInWithPassword(boss.email, "right-password")).error).toMatch(/wait/);
    ip.value = "203.0.113.21";
    expect((await signInWithPassword(boss.email, "right-password")).user?.id).toBe(boss.id);
    // Guesses from many addresses do close the account, except to a browser that signed in before.
    await createSession(boss);
    const known = jar.get("mt_known")!;
    jar.clear();
    await db.authThrottle.update({ where: { key: `email:${boss.email}` }, data: { count: 40, firstAt: new Date(), lockedUntil: new Date(Date.now() + 600_000) } });
    ip.value = "203.0.113.22";
    expect((await signInWithPassword(boss.email, "right-password")).error).toMatch(/wait/);
    jar.set("mt_known", known);
    expect((await signInWithPassword(boss.email, "right-password")).user?.id).toBe(boss.id);
  });

  it("doesn't use up the address's allowance on correct sign-ins", async () => {
    ip.value = "203.0.113.7";
    for (let i = 0; i < 30; i++) expect((await signInWithPassword(boss.email, "right-password")).user?.id).toBe(boss.id);
  }, 60_000);

  it("limits new accounts from one address", async () => {
    ip.value = "203.0.113.8";
    const join = (i: number) => signupAction(undefined, fd({ name: "New Person", email: emp.email, mobile: "9876543210", password: `password-${i}`, consent: "on" }));
    for (let i = 0; i < 10; i++) expect((await join(i))?.error).toMatch(/already exists/);
    expect((await join(11))?.error).toMatch(/Too many attempts/);
  });
});

describe("small things", () => {
  it("only redirects within the site", async () => {
    for (const bad of ["//evil.test", "/\\evil.test", "/\t/evil.test", "/\n/evil.test", "/.//evil.test", "/admin/..//evil.test", "https://evil.test", "javascript:alert(1)", "", null]) expect(safeNext(bad)).toBeNull();
    for (const good of ["/", "/trips", "/checkout/abc?x=1#y"]) expect(safeNext(good)).toBe(good);
    expect(await redirectOf(logoutAction(fd({ next: "//evil.test" })))).toBe("/");
    expect(await redirectOf(logoutAction(fd({ next: "/corporate/login" })))).toBe("/corporate/login");
  });

  it("keeps spreadsheet formulas out of the corporate export", () => {
    expect(csvCell('=HYPERLINK("http://x","y")')).toBe(`"'=HYPERLINK(""http://x"",""y"")"`);
    for (const c of ["+1+1", "-2+3", "@SUM(A1)", "\t=1"]) expect(csvCell(c)).toBe(`'${c}`);
    expect(csvCell(-120.5)).toBe("-120.5");
    expect(csvCell("Ravi")).toBe("Ravi");
  });
});
