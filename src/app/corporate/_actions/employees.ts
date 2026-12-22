"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireCorporate } from "@/lib/auth";
import { db } from "@/lib/db";
import type { User } from "@prisma/client";
import { dropTemporaryPasswords, firstPassword, isTaken, unopened } from "@/lib/accounts";
import { afterReply } from "@/lib/after-reply";
import { createSession } from "@/lib/auth";
import { emailEnabled } from "@/lib/email";
import { sendCompanyLink, sendResetLink } from "@/lib/password-reset";
import { allow } from "@/lib/rate-limit";

const HOUR = 3600_000;
const MAX_EMPLOYEES = 5000;
const SLOW_DOWN = "That's a lot of changes in a short time. Please wait a little and try again.";
/** The same words for every account outside the company, so this form isn't a way to look people up. */
const CANT_ADD = "This email can't be added to your company. Please contact MaxTravel if you think it should be.";

export type EmployeeState =
  | { error?: string; fieldErrors?: Record<string, string> }
  // No password when a link was emailed instead.
  | { created: true; name: string; email: string; password: string | null }
  | { reset: true; name: string; email: string; password: string | null }
  | undefined;

const opt = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null);

const schema = z.object({
  id: z.string().max(64).optional().transform((s) => s || undefined),
  name: z.string().trim().min(2, "Enter the employee's full name.").max(100),
  email: z.string().trim().toLowerCase().email("Enter a valid work email."),
  phone: z
    .string()
    .transform((s) => s.replace(/\D/g, "").replace(/^91(?=\d{10}$)/, ""))
    .pipe(z.string().regex(/^([6-9]\d{9})?$/, "Enter a 10-digit mobile number or leave it blank."))
    .transform((s) => s || null),
  role: z.enum(["CORP_TRAVELLER", "CORP_APPROVER", "CORP_ADMIN"], { message: "Choose a role." }),
  approverId: opt(64),
  department: opt(60),
  costCenter: opt(40),
  employeeCode: opt(30),
});

const read = (fd: FormData, k: string) => String(fd.get(k) ?? "");

export async function saveEmployeeAction(_: EmployeeState, fd: FormData): Promise<EmployeeState> {
  const admin = await requireCorporate(["CORP_ADMIN"]);
  const companyId = admin.companyId!;
  if (!allow(`employee-save:${companyId}`, 120, HOUR)) return { error: SLOW_DOWN };
  const parsed = schema.safeParse(Object.fromEntries(["id", "name", "email", "phone", "role", "approverId", "department", "costCenter", "employeeCode"].map((k) => [k, read(fd, k)])));
  if (!parsed.success) {
    const fieldErrors: Record<string, string> = {};
    for (const i of parsed.error.issues) fieldErrors[String(i.path[0])] ??= i.message;
    return { error: "Please fix the highlighted fields.", fieldErrors };
  }
  const v = parsed.data;

  // Never trust ids from the form: the employee and their approver must both belong to this company.
  const existing = v.id ? await db.user.findFirst({ where: { id: v.id, companyId } }) : null;
  if (v.id && !existing) return { error: "That employee isn't part of your company." };
  if (v.approverId) {
    if (v.approverId === v.id) return { fieldErrors: { approverId: "An employee can't approve their own trips." } };
    const appr = await db.user.findFirst({ where: { id: v.approverId, companyId, active: true, role: { in: ["CORP_APPROVER", "CORP_ADMIN"] } } });
    if (!appr) return { fieldErrors: { approverId: "Choose an active approver or admin from your company." } };
  }
  const clash = await db.user.findUnique({ where: { email: v.email } });
  // An account someone opened with this address but never confirmed belongs to nobody yet.
  const free = clash && !v.id && !clash.companyId && unopened(clash) ? clash : null;
  if (clash && clash.id !== v.id && !free) return { fieldErrors: { email: clash.companyId === companyId ? `Already used by ${clash.name}.` : CANT_ADD } };
  if (v.employeeCode) {
    const codeClash = await db.user.findFirst({ where: { companyId, employeeCode: v.employeeCode, NOT: v.id ? { id: v.id } : undefined } });
    if (codeClash) return { fieldErrors: { employeeCode: `Already used by ${codeClash.name}.` } };
  }
  if (existing && existing.id === admin.id && v.role !== "CORP_ADMIN") return { fieldErrors: { role: "You can't remove your own admin access. Ask another admin." } };

  const data = { name: v.name, email: v.email, phone: v.phone, role: v.role, approverId: v.approverId, department: v.department, costCenter: v.costCenter, employeeCode: v.employeeCode };
  if (existing) {
    const moved = existing.email !== v.email;
    const self = existing.id === admin.id;
    // A new address may be a new person: old sessions, links and saved passports don't go with it.
    const first = moved && !self ? await firstPassword() : null;
    const saved = await db.$transaction(async (tx) => {
      if (existing.role === "CORP_ADMIN" && v.role !== "CORP_ADMIN") await dropTemporaryPasswords(tx, companyId);
      if (moved) {
        await tx.passwordReset.deleteMany({ where: { userId: existing.id, usedAt: null } });
        if (!self) await tx.savedTraveller.deleteMany({ where: { userId: existing.id } });
      }
      return tx.user.update({ where: { id: existing.id }, data: { ...data, ...(moved ? { emailPending: true, credentialsVersion: { increment: 1 } } : {}), ...first?.data } });
    });
    if (moved && self) await createSession(saved);
    if (first && !first.password) await afterReply("invite-mail", () => sendCompanyLink(saved, admin.company.name));
    revalidatePath("/corporate/employees");
    if (first?.password) return { reset: true, name: v.name, email: v.email, password: first.password };
    redirect(`/corporate/employees?saved=${existing.id}`);
  }
  if ((await db.user.count({ where: { companyId } })) >= MAX_EMPLOYEES) return { error: "Your company has reached the largest number of employees we support online. Please contact MaxTravel." };
  const r = await addEmployee({ ...data, companyId }, admin.company.name, free);
  if (!r) return { fieldErrors: { email: CANT_ADD } };
  if (r.send) await afterReply("invite-mail", r.send);
  revalidatePath("/corporate/employees");
  return { created: true, name: v.name, email: v.email, password: r.password };
}

type NewEmployee = Pick<User, "name" | "email" | "role" | "approverId" | "department" | "costCenter" | "employeeCode"> & { phone?: string | null; companyId: string };

/** Opens the account, waiting for the person to follow an emailed link (or with a temporary password). Null when the address was just taken. */
async function addEmployee(data: NewEmployee, company: string, free: User | null) {
  const first = await firstPassword();
  const row = { ...data, ...first.data, emailPending: true };
  try {
    const user = free ? await db.user.update({ where: { id: free.id }, data: row }) : await db.user.create({ data: row });
    return { password: first.password, send: first.password ? null : () => sendCompanyLink(user, company) };
  } catch (e) {
    if (isTaken(e)) return null;
    throw e;
  }
}

export async function resetPasswordAction(_: EmployeeState, fd: FormData): Promise<EmployeeState> {
  const admin = await requireCorporate(["CORP_ADMIN"]);
  const emp = await db.user.findFirst({ where: { id: read(fd, "id"), companyId: admin.companyId! } });
  if (!emp) return { error: "That employee isn't part of your company." };
  if (!allow(`employee-reset:${emp.id}`, 5, HOUR)) return { error: SLOW_DOWN };
  if (emailEnabled()) {
    try {
      await (unopened(emp) ? sendCompanyLink(emp, admin.company.name) : sendResetLink(emp, admin.company.name));
    } catch (e) {
      console.error("[employee-reset] send failed:", (e as Error).message);
      return { error: "We couldn't send the email just now. Please try again in a few minutes." };
    }
    // The old password stops working and the employee is signed out everywhere.
    await db.user.update({ where: { id: emp.id }, data: { ...(await firstPassword()).data, credentialsVersion: { increment: 1 } } });
    return { reset: true, name: emp.name, email: emp.email, password: null };
  }
  const first = await firstPassword();
  // Whoever asked for this sees the temporary password, so the passports and birth dates the employee
  // saved don't stay behind it. Also signs them out everywhere and cancels any link in their inbox.
  await db.$transaction([
    db.user.update({ where: { id: emp.id }, data: { ...first.data, credentialsVersion: { increment: 1 } } }),
    db.passwordReset.deleteMany({ where: { userId: emp.id, usedAt: null } }),
    db.savedTraveller.deleteMany({ where: { userId: emp.id } }),
  ]);
  return { reset: true, name: emp.name, email: emp.email, password: first.password };
}

export async function toggleActiveAction(fd: FormData) {
  const admin = await requireCorporate(["CORP_ADMIN"]);
  const emp = await db.user.findFirst({ where: { id: read(fd, "id"), companyId: admin.companyId! } });
  if (!emp) redirect("/corporate/employees?error=notfound");
  if (emp.id === admin.id) redirect("/corporate/employees?error=self");
  await db.$transaction(async (tx) => {
    // They may have seen colleagues' temporary passwords, so the unused ones stop working with them.
    if (emp.active && emp.role === "CORP_ADMIN") await dropTemporaryPasswords(tx, admin.companyId!);
    await tx.user.update({ where: { id: emp.id }, data: { active: !emp.active, credentialsVersion: { increment: 1 } } });
  });
  revalidatePath("/corporate/employees");
  redirect(`/corporate/employees?${emp.active ? "deactivated" : "reactivated"}=${emp.id}`);
}

export type ImportState =
  | {
      done?: boolean;
      error?: string;
      created?: { name: string; email: string; password: string | null }[];
      problems?: { line: number; text: string; reason: string }[];
    }
  | undefined;

export async function bulkImportAction(_: ImportState, fd: FormData): Promise<ImportState> {
  const admin = await requireCorporate(["CORP_ADMIN"]);
  const companyId = admin.companyId!;
  // Each line can mean a password hash or an email, so imports are few, and one at a time.
  if (!allow(`employee-import-now:${companyId}`, 1, 20_000) || !allow(`employee-import:${companyId}`, 6, HOUR)) return { error: SLOW_DOWN };
  const raw = read(fd, "csv").slice(0, 50_000);
  const approverId = read(fd, "approverId") || null;
  if (approverId && !(await db.user.findFirst({ where: { id: approverId, companyId, active: true, role: { in: ["CORP_APPROVER", "CORP_ADMIN"] } } }))) {
    return { error: "Choose an approver from your company." };
  }
  const lines = raw.split(/\r?\n/).map((l, i) => ({ n: i + 1, text: l.trim() })).filter((l) => l.text);
  if (!lines.length) return { error: "Paste at least one line: name, email, department, cost centre, employee code." };
  if (lines.length > 200) return { error: "Import up to 200 employees at a time." };

  const problems: { line: number; text: string; reason: string }[] = [];
  const valid: { line: number; name: string; email: string; department: string | null; costCenter: string | null; employeeCode: string | null }[] = [];
  const seenEmail = new Set<string>();
  const seenCode = new Set<string>();
  const email = z.string().email();
  for (const l of lines) {
    const cells = l.text.split(/[,\t]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    if (l.n === 1 && /^name$/i.test(cells[0]) && /e-?mail/i.test(cells[1] ?? "")) continue; // header row
    const [name = "", em = "", department = "", costCenter = "", employeeCode = ""] = cells;
    const e = em.toLowerCase();
    if (name.length < 2) problems.push({ line: l.n, text: l.text, reason: "Name is missing." });
    else if (!email.safeParse(e).success) problems.push({ line: l.n, text: l.text, reason: "Email isn't valid." });
    else if (seenEmail.has(e)) problems.push({ line: l.n, text: l.text, reason: "Email appears twice in this list." });
    else if (employeeCode && seenCode.has(employeeCode)) problems.push({ line: l.n, text: l.text, reason: "Employee code appears twice in this list." });
    else {
      seenEmail.add(e);
      if (employeeCode) seenCode.add(employeeCode);
      valid.push({ line: l.n, name: name.slice(0, 100), email: e, department: department.slice(0, 60) || null, costCenter: costCenter.slice(0, 40) || null, employeeCode: employeeCode.slice(0, 30) || null });
    }
  }
  if ((await db.user.count({ where: { companyId } })) + valid.length > MAX_EMPLOYEES) return { error: "This would go over the largest number of employees we support online. Please contact MaxTravel." };
  const known = new Map((await db.user.findMany({ where: { email: { in: valid.map((v) => v.email) } } })).map((u) => [u.email, u]));
  const codes = valid.map((v) => v.employeeCode).filter((c): c is string => !!c);
  const takenCodes = new Set((await db.user.findMany({ where: { companyId, employeeCode: { in: codes } }, select: { employeeCode: true } })).map((u) => u.employeeCode));
  const created: { name: string; email: string; password: string | null }[] = [];
  const invites: (() => Promise<unknown>)[] = [];
  valid.sort((a, b) => a.line - b.line);
  for (const v of valid) {
    const has = known.get(v.email);
    const free = has && !has.companyId && unopened(has) ? has : null;
    if (has && !free) {
      problems.push({ line: v.line, text: `${v.name}, ${v.email}`, reason: has.companyId === companyId ? "Already on your employee list." : "This email can't be added. Please contact MaxTravel." });
      continue;
    }
    if (v.employeeCode && takenCodes.has(v.employeeCode)) {
      problems.push({ line: v.line, text: `${v.name}, ${v.email}`, reason: `Employee code ${v.employeeCode} is already in use.` });
      continue;
    }
    const { line: _line, ...fields } = v;
    void _line;
    const r = await addEmployee({ ...fields, role: "CORP_TRAVELLER", companyId, approverId }, admin.company.name, free);
    if (!r) {
      problems.push({ line: v.line, text: `${v.name}, ${v.email}`, reason: "This email can't be added. Please contact MaxTravel." });
      continue;
    }
    if (r.send) invites.push(r.send);
    created.push({ name: v.name, email: v.email, password: r.password });
  }
  if (invites.length) {
    await afterReply("invite-mail", async () => {
      for (const send of invites) await send().catch((e) => console.error("[invite-mail] failed:", (e as Error).message));
    });
  }
  problems.sort((a, b) => a.line - b.line);
  revalidatePath("/corporate/employees");
  return { done: true, created, problems };
}
