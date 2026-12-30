import { beforeEach, describe, expect, it, vi } from "vitest";

// Opening accounts, invitations, temporary passwords, mobile numbers and admin two-step, end to end.
const jar = vi.hoisted(() => new Map<string, string>());
const mails = vi.hoisted(() => [] as { to: string; subject: string; text: string }[]);
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (n: string) => (jar.has(n) ? { name: n, value: jar.get(n)! } : undefined),
    set: (n: string, v: string) => void jar.set(n, v),
    delete: (n: string | { name: string }) => void jar.delete(typeof n === "string" ? n : n.name),
  }),
  headers: async () => new Headers(),
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail: async (m: { to: string[]; subject: string; text: string }) => void mails.push({ to: m.to[0], subject: m.subject, text: m.text }) }) },
}));

import { loginAction, signupAction } from "@/app/(site)/login/actions";
import { corporateLoginAction, corporateRegisterAction } from "@/app/corporate/_actions/auth";
import { bulkImportAction, resetPasswordAction, saveEmployeeAction, toggleActiveAction } from "@/app/corporate/_actions/employees";
import { setCompanyStatusAction } from "@/lib/admin/actions/corporates";
import { adminCodeAction, adminLoginAction } from "@/lib/admin/actions/auth";
import { createSession, currentUser, hashPassword, signInWithPassword } from "@/lib/auth";
import { confirmPhone, requestLoginOtp, requestPhoneCode, verifyLoginOtp } from "@/lib/otp-login";
import { requestPasswordReset, resetPassword } from "@/lib/password-reset";
import { resetRateLimits } from "@/lib/rate-limit";
import { totpAt } from "@/lib/totp";
import { db } from "@/lib/db";

const fd = (o: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(o)) f.set(k, v);
  return f;
};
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
const tokenIn = (s: string) => /token=([\w-]+)/.exec(s)![1];
const find = (email: string) => db.user.findUnique({ where: { email } });
const signup = (email: string, mobile = "9876500001") => signupAction(undefined, fd({ name: "New Person", email, mobile, password: "attacker-password", consent: "on" }));
let n = 0;
async function company() {
  const c = await db.company.create({ data: { name: `Links ${++n}`, contactEmail: "x@links.test", status: "ACTIVE", billingMode: "WALLET" } });
  const admin = await db.user.create({ data: { email: `admin${n}@links.test`, name: "Admin", role: "CORP_ADMIN", companyId: c.id, passwordHash: await hashPassword("right-password") } });
  return { c, admin };
}
const employee = (email: string, over: Record<string, string> = {}) => fd({ id: "", name: "Asha Rao", email, phone: "", role: "CORP_TRAVELLER", approverId: "", department: "", costCenter: "", employeeCode: "", ...over });

beforeEach(async () => {
  jar.clear();
  mails.length = 0;
  resetRateLimits();
  vi.unstubAllEnvs();
  await db.authThrottle.deleteMany();
  await db.passwordReset.deleteMany();
  await db.user.deleteMany({ where: { email: { endsWith: "@links.test" } } });
});
const mailOn = () => vi.stubEnv("SMTP_URL", "smtp://localhost:2525");

describe("opening an account with email on", () => {
  beforeEach(mailOn);

  it("answers the same for a new and an existing address, and only the mailbox learns more", async () => {
    await db.user.create({ data: { email: "old@links.test", name: "Old", role: "CUSTOMER", passwordHash: await hashPassword("right-password") } });
    expect(await signup("old@links.test")).toEqual({ sent: "old@links.test", fields: expect.any(Object) });
    expect(await signup("new@links.test")).toEqual({ sent: "new@links.test", fields: expect.any(Object) });
    expect(mails.map((m) => m.subject)).toEqual(["You already have a MaxTravel account", "Finish creating your MaxTravel account"]);
    expect(mails[0].text).not.toContain("token=");
    expect(jar.has("mt_session")).toBe(false);
    expect((await signInWithPassword("new@links.test", "attacker-password")).user).toBeUndefined();
    expect(await resetPassword(tokenIn(mails[1].text), "my-own-password")).toMatchObject({ ok: true, purpose: "SIGNUP" });
    expect((await signInWithPassword("new@links.test", "my-own-password")).user?.emailPending).toBe(false);
  });

  it("lets a company confirm its email before it can be approved", async () => {
    const reg = { companyName: "Reg Co", legalName: "Reg Co Pvt", gstin: "29ABCDE1234F1ZW", address: "1 Main Road", city: "Pune", state: "Maharashtra", adminName: "Reg Admin", email: "reg@links.test", mobile: "9876500002", password: "", spend: "UNDER_1L", billing: "WALLET", terms: "on" };
    expect(await corporateRegisterAction(undefined, fd(reg))).toMatchObject({ ok: true, confirm: true });
    const u = (await find("reg@links.test"))!;
    const boss = await db.user.create({ data: { email: "staff@links.test", name: "Staff", role: "ADMIN" } });
    await createSession(boss, { mfa: true });
    const approve = () => setCompanyStatusAction(null, fd({ id: u.companyId!, status: "ACTIVE" }));
    expect(await approve()).toMatchObject({ ok: false, message: expect.stringMatching(/confirmed/) });
    // Nobody confirmed it, so the same company can still be registered by its real owner.
    expect(await corporateRegisterAction(undefined, fd({ ...reg, companyName: "Reg Co Again" }))).toMatchObject({ ok: true });
    const id = (await find("reg@links.test"))!.companyId!;
    expect(id).not.toBe(u.companyId);
    expect((await resetPassword(tokenIn(mails.at(-1)!.text), "my-own-password")).ok).toBe(true);
    expect((await setCompanyStatusAction(null, fd({ id, status: "ACTIVE" })))?.ok).toBe(true);
  });

  it("invites employees by email and never shows a password", async () => {
    const { admin, c } = await company();
    await createSession(admin);
    expect(await saveEmployeeAction(undefined, employee("asha@links.test"))).toMatchObject({ created: true, password: null });
    expect(await find("asha@links.test")).toMatchObject({ companyId: c.id, passwordHash: null, emailPending: true });
    expect((await bulkImportAction(undefined, fd({ csv: "Ravi Kumar, ravi@links.test\nOld One, asha@links.test", approverId: "" })))).toMatchObject({ created: [{ password: null }], problems: [{ reason: "Already on your employee list." }] });
    expect(mails.map((m) => m.to)).toEqual(["asha@links.test", "ravi@links.test"]);
    await resetPassword(tokenIn(mails[0].text), "my-own-password");
    expect(await find("asha@links.test")).toMatchObject({ companyId: c.id, emailPending: false });
    expect(await resetPasswordAction(undefined, fd({ id: (await find("asha@links.test"))!.id }))).toMatchObject({ reset: true, password: null });
    expect((await signInWithPassword("asha@links.test", "my-own-password")).user).toBeUndefined();
  });

  it("lets the owner of an invited address open a personal account instead", async () => {
    const { admin } = await company();
    await createSession(admin);
    await saveEmployeeAction(undefined, employee("mine@links.test"));
    jar.clear();
    await signup("mine@links.test");
    await resetPassword(tokenIn(mails.at(-1)!.text), "my-own-password");
    expect(await find("mine@links.test")).toMatchObject({ companyId: null, role: "CUSTOMER" });
  });

  it("gives the same words for every account outside the company", async () => {
    const { admin } = await company();
    await db.user.create({ data: { email: "else@links.test", name: "Else", role: "CUSTOMER", passwordHash: "x" } });
    await createSession(admin);
    const r = await saveEmployeeAction(undefined, employee("else@links.test"));
    expect(JSON.stringify(r)).toMatch(/can't be added/);
  });

  it("limits reset emails that are asked for together", async () => {
    await db.user.create({ data: { email: "flood@links.test", name: "F", role: "CUSTOMER", passwordHash: "x" } });
    const r = await Promise.all(Array.from({ length: 12 }, () => requestPasswordReset("flood@links.test")));
    expect(r.filter((x) => x.ok).length).toBeLessThanOrEqual(5);
    expect(mails.length).toBeLessThanOrEqual(5);
  });
});

describe("temporary passwords with email off", () => {
  it("only open the step to choose your own, and run out", async () => {
    const { admin } = await company();
    await createSession(admin);
    const r = (await saveEmployeeAction(undefined, employee("temp@links.test"))) as { password: string };
    jar.clear();
    const sign = () => corporateLoginAction(undefined, fd({ email: "temp@links.test", password: r.password }));
    const to = await redirectOf(sign());
    expect(to).toMatch(/^\/reset-password\?token=/);
    expect(jar.has("mt_session")).toBe(false);
    await db.user.updateMany({ where: { email: "temp@links.test" }, data: { tempPasswordExpiresAt: new Date(0) } });
    expect((await sign())?.error).toMatch(/expired/);
    expect((await resetPassword(tokenIn(to!), "my-own-password")).ok).toBe(true);
    expect(await redirectOf(corporateLoginAction(undefined, fd({ email: "temp@links.test", password: "my-own-password" })))).toBe("/corporate");
  });

  it("stop working when the admin who saw them is switched off", async () => {
    const { admin, c } = await company();
    const second = await db.user.create({ data: { email: "second@links.test", name: "Second", role: "CORP_ADMIN", companyId: c.id, passwordHash: "x" } });
    await createSession(admin);
    const r = (await saveEmployeeAction(undefined, employee("temp2@links.test"))) as { password: string };
    await createSession(second);
    await redirectOf(toggleActiveAction(fd({ id: admin.id })));
    expect((await signInWithPassword("temp2@links.test", r.password)).user).toBeUndefined();
  });

  it("remove what the employee saved, and a new address ends old sessions", async () => {
    const { admin, c } = await company();
    const e = await db.user.create({ data: { email: "was@links.test", name: "Was", role: "CORP_TRAVELLER", companyId: c.id, passwordHash: "x" } });
    const save = () => db.savedTraveller.create({ data: { userId: e.id, title: "Mr", firstName: "A", lastName: String(Math.random()), type: "ADULT", passportNo: "P1" } });
    await save();
    await createSession(e);
    const old = jar.get("mt_session")!;
    await createSession(admin);
    await resetPasswordAction(undefined, fd({ id: e.id }));
    expect(await db.savedTraveller.count({ where: { userId: e.id } })).toBe(0);
    await save();
    expect(await saveEmployeeAction(undefined, employee("now@links.test", { id: e.id }))).toMatchObject({ reset: true });
    expect(await db.savedTraveller.count({ where: { userId: e.id } })).toBe(0);
    jar.set("mt_session", old);
    expect(await currentUser()).toBeNull();
  });
});

describe("asking for the sign-up email again", () => {
  it("keeps the earlier link working until one of them is used", async () => {
    mailOn();
    await signup("twice@links.test");
    await signup("twice@links.test");
    const [first, second] = mails.map((m) => tokenIn(m.text));
    expect(first).not.toBe(second);
    expect((await resetPassword(first, "my-own-password")).ok).toBe(true);
    expect((await resetPassword(second, "another-password")).ok).toBe(false);
  });

  it("says so when no more emails go out, the same with or without an account", async () => {
    mailOn();
    await db.user.create({ data: { email: "has@links.test", name: "Has", role: "CUSTOMER", passwordHash: "x" } });
    const answers = [];
    for (const email of ["has@links.test", "hasnt@links.test"]) {
      await db.authThrottle.deleteMany();
      mails.length = 0;
      for (let i = 0; i < 5; i++) expect(await signup(email)).toEqual({ sent: email, fields: expect.any(Object) });
      const r = await signup(email);
      expect(r?.sent).toBeUndefined();
      expect(r?.fields?.email).toBe(email);
      answers.push(r?.error);
      expect(mails).toHaveLength(5);
    }
    expect(answers[0]).toMatch(/several links already.*15 minutes/);
    expect(answers[1]).toBe(answers[0]);
  });
});

describe("mobile numbers", () => {
  it("can't be used to log in until a code confirmed them, and a reset drops an unconfirmed one", async () => {
    vi.stubEnv("SMS_PROVIDER", "log");
    vi.stubEnv("OTP_LOGIN", "on");
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const sent = () => log.mock.calls.filter((c) => String(c[0]).startsWith("[sms]")).map((c) => (c[1] as { otp: string }).otp);
    const planted = await db.user.create({ data: { email: "planted@links.test", name: "Planted", role: "CUSTOMER", phone: "9812345678", passwordHash: "x" } });
    const mine = await db.user.create({ data: { email: "owner@links.test", name: "Owner", role: "CUSTOMER", passwordHash: "x" } });
    expect((await requestLoginOtp("9812345678")).ok).toBe(true);
    expect(sent()).toHaveLength(0);
    // The answer to a second request is the same for a number without an account.
    expect((await requestLoginOtp("9812345678")).ok).toBe(false);
    resetRateLimits();
    await requestPhoneCode(mine.id, "9812345678");
    expect((await verifyLoginOtp("9812345678", sent()[0])).user).toBeUndefined(); // a code for one purpose only
    expect((await confirmPhone(planted.id, "9812345678", sent()[0])).ok).toBe(false);
    expect((await confirmPhone(mine.id, "9812345678", sent()[0])).ok).toBe(true);
    resetRateLimits();
    await requestLoginOtp("9812345678");
    expect((await verifyLoginOtp("9812345678", sent()[1])).user?.id).toBe(mine.id);
    log.mockRestore();
    mailOn();
    await requestPasswordReset("planted@links.test");
    await resetPassword(tokenIn(mails[0].text), "my-own-password");
    expect((await find("planted@links.test"))!.phone).toBeNull();
  });
});

describe("admin two-step", () => {
  it("needs the setup code, ends older sessions, and takes each code once", async () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "error").mockImplementation(() => {});
    const a = await db.user.create({ data: { email: "root@links.test", name: "Root", role: "ADMIN", passwordHash: await hashPassword("right-password") } });
    const login = () => adminLoginAction(null, fd({ email: a.email, password: "right-password", next: "" }));
    const s = (await login()) as { step: string; secret: string; mail: string };
    expect(s).toMatchObject({ step: "setup", mail: "off" });
    expect(JSON.stringify({ ...s, qr: "" })).not.toMatch(/setup code/i);
    const code = () => totpAt(s.secret);
    expect(await adminCodeAction(s as never, fd({ code: code(), setupCode: "WRONG" }))).toMatchObject({ error: expect.stringMatching(/code from the email/) });
    const setupCode = /: (\S+)$/.exec(String(log.mock.calls.find((c) => String(c[0]).startsWith("[admin-setup]"))![0]))![1];
    const c1 = code();
    expect(await redirectOf(adminCodeAction(s as never, fd({ code: c1, setupCode })))).toBe("/admin");
    expect((await currentUser())?.id).toBe(a.id);
    expect((await find(a.email))!.credentialsVersion).toBe(1);
    jar.clear();
    expect(await login()).toMatchObject({ step: "code" });
    expect(await adminCodeAction({ step: "code" }, fd({ code: c1 }))).toMatchObject({ error: expect.stringMatching(/already used/) });
    expect(await redirectOf(adminCodeAction({ step: "code" }, fd({ code: totpAt(s.secret, Date.now() + 30_000) })))).toBe("/admin");
    vi.restoreAllMocks();
  });
  it("carries on with the same setup in one browser, and never shows it to another", async () => {
    vi.spyOn(console, "log").mockImplementation(() => {});
    vi.spyOn(console, "warn").mockImplementation(() => {});
    mailOn();
    const a = await db.user.create({ data: { email: "mac@links.test", name: "Mac", role: "ADMIN", passwordHash: await hashPassword("right-password") } });
    type S = { step: string; secret: string; mail: string; qr: string; error?: string };
    const login = async () => (await adminLoginAction(null, fd({ email: a.email, password: "right-password", next: "" }))) as S;
    const mailed = () => mails.filter((m) => m.to === a.email).map((m) => /setup code: (\S+)/.exec(m.text)?.[1]).filter(Boolean) as string[];
    const first = await login();
    expect(first).toMatchObject({ step: "setup", mail: "sent" });
    expect(first.qr).toMatch(/^data:image\/svg/);
    const again = await login();
    expect(again.secret).toBe(first.secret);
    expect(mailed()).toHaveLength(2);
    expect(new Set(mailed()).size).toBe(1);
    // Sending again gives the same code, but not twice in a row.
    const resent = (await adminCodeAction(again as never, fd({ intent: "resend" }))) as S;
    expect(resent).toMatchObject({ step: "setup", mail: "sent", resent: 1 });
    expect(await adminCodeAction(again as never, fd({ intent: "resend" }))).toMatchObject({ step: "setup", error: expect.stringMatching(/half a minute/) });
    for (let i = 0; i < 7; i++) expect((await login()).mail).toBe("sent");
    expect((await login()).mail).toBe("earlier");
    expect(mailed()).toHaveLength(10);

    // Someone else with the password gets a different key, and the first browser is told to start again.
    const mine = new Map(jar);
    jar.clear();
    const other = await login();
    expect(other.secret).not.toBe(first.secret);
    expect(other.mail).toBe("limit");
    const theirs = new Map(jar);
    jar.clear();
    mine.forEach((v, k) => jar.set(k, v));
    const stale = (await adminCodeAction(first as never, fd({ code: totpAt(first.secret), setupCode: mailed()[0] }))) as S;
    expect(stale).toMatchObject({ error: expect.stringMatching(/another browser/) });
    expect(stale.step).toBeUndefined();
    jar.clear();
    theirs.forEach((v, k) => jar.set(k, v));
    expect(await adminCodeAction(other as never, fd({ code: totpAt(other.secret), setupCode: mailed()[0] }))).toMatchObject({ error: expect.stringMatching(/code from the email/) });
    expect((await find(a.email))!.totpEnabledAt).toBeNull();
    vi.restoreAllMocks();
  });
  it("sends customers with a temporary password to the same step", async () => {
    await db.user.create({ data: { email: "cust@links.test", name: "C", role: "CUSTOMER", passwordHash: await hashPassword("temp-pass-1"), mustChangePassword: true, tempPasswordExpiresAt: new Date(Date.now() + 60_000) } });
    expect(await redirectOf(loginAction(undefined, fd({ email: "cust@links.test", password: "temp-pass-1" })))).toMatch(/^\/reset-password/);
  });
});
