"use server";
import { db } from "@/lib/db";
import { appUrl, emailEnabled, mailLayout, sendMail } from "@/lib/email";
import { money } from "@/lib/format";
import { audit } from "../audit";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";

type R = { ok: boolean; message?: string } | null;
export type FormState = { ok?: boolean; message?: string; errors?: Record<string, string> } | null;

const amount = (v: FormDataEntryValue | null) => Number(String(v ?? "").replace(/[,₹\s]/g, ""));

export async function setCompanyStatusAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const status = String(fd.get("status"));
    if (!["ACTIVE", "SUSPENDED", "PENDING"].includes(status)) return { ok: false, message: "Unknown status." };
    if (status === "ACTIVE" && emailEnabled() && !(await db.user.count({ where: { companyId: id, role: "CORP_ADMIN", active: true, emailPending: false } }))) {
      return { ok: false, message: "Nobody has confirmed the work email of this registration yet. Their travel admin has to open the link we emailed first (or ask for a new one with 'Forgot your password')." };
    }
    let was = "";
    const c = await db.$transaction(async (tx) => {
      const old = await tx.company.findUniqueOrThrow({ where: { id } });
      was = old.status;
      await audit(tx, admin, "company-status", `${old.name} (${id})`, { status: old.status }, { status });
      return tx.company.update({ where: { id }, data: { status } });
    });
    refreshAdmin(`/admin/corporates/${id}`, "/admin/corporates");
    if (status === "ACTIVE" && was !== "ACTIVE") {
      const told = await tellApproved(c, was === "SUSPENDED");
      return { ok: true, message: `${c.name} is approved, so their team can book now. ${told.length ? `We've emailed ${told.join(", ")}.` : "We couldn't email them, so please let them know yourself."}` };
    }
    return { ok: true, message: status === "ACTIVE" ? `${c.name} is already approved.` : status === "SUSPENDED" ? `${c.name} is suspended. Nobody there can make new bookings.` : `${c.name} moved back to pending.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

/** Tells the company's travel admins that they can start. Returns the addresses it reached. */
async function tellApproved(c: { id: string; name: string }, again: boolean) {
  const reached: string[] = [];
  for (const u of await db.user.findMany({ where: { companyId: c.id, role: "CORP_ADMIN", active: true }, take: 5 })) {
    const { html, text } = mailLayout(
      again ? "Your business account is active again" : "Your business account is approved",
      [`Hi ${u.name.split(" ")[0]},`, `${c.name} can book with MaxTravel Business now.`, ...(again ? [] : ["Sign in to add your employees, choose who approves trips and set your travel policy."])],
      { label: "Sign in", href: `${appUrl()}/corporate/login` },
    );
    const sent = await sendMail(u.email, again ? "Your MaxTravel Business account is active again" : "Your MaxTravel Business account is approved", html, text).catch((e) => ({ sent: false as const, reason: (e as Error).message }));
    if (sent.sent) reached.push(u.email);
    else console.warn(`[corporate] approval email for ${c.id} not sent:`, sent.reason);
  }
  return reached;
}

export async function saveBillingAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const billingMode = String(fd.get("billingMode"));
    if (!["WALLET", "CREDIT", "CARD"].includes(billingMode)) return { ok: false, errors: { billingMode: "Pick a billing mode" } };
    const limit = amount(fd.get("creditLimit"));
    if (!Number.isFinite(limit) || limit < 0 || limit > 100_000_000) return { ok: false, errors: { creditLimit: "Enter an amount between ₹0 and ₹10 crore" } };
    const c = await db.company.findUnique({ where: { id } });
    if (!c) return { ok: false, message: "Company not found." };
    if (billingMode === "CREDIT" && limit < c.creditUsed) return { ok: false, errors: { creditLimit: `Can't be below the ${money(c.creditUsed)} already used` } };
    await db.$transaction(async (tx) => {
      await tx.company.update({ where: { id }, data: { billingMode, creditLimit: limit } });
      await audit(tx, admin, "company-billing", `${c.name} (${id})`, { billingMode: c.billingMode, creditLimit: c.creditLimit }, { billingMode, creditLimit: limit });
    });
    refreshAdmin(`/admin/corporates/${id}`, "/admin/corporates");
    return { ok: true, message: "Billing settings saved." };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function addWalletFundsAction(_p: FormState, fd: FormData): Promise<FormState> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id"));
    const amt = Math.round(amount(fd.get("amount")) * 100) / 100;
    const note = String(fd.get("note") ?? "").trim();
    const errors: Record<string, string> = {};
    if (!Number.isFinite(amt) || amt <= 0) errors.amount = "Enter an amount above ₹0";
    else if (amt > 10_000_000) errors.amount = "That's over ₹1 crore — split it into smaller top-ups";
    if (note.length < 3) errors.note = "Add the payment reference (UTR / cheque no.)";
    if (Object.keys(errors).length) return { ok: false, errors };
    const c = await db.$transaction(async (tx) => {
      const co = await tx.company.update({ where: { id }, data: { walletBalance: { increment: amt } } });
      await audit(tx, admin, "company-wallet", `${co.name} (${id})`, null, { added: amt, balance: co.walletBalance, note });
      await tx.walletTxn.create({ data: { companyId: id, type: "CREDIT", amount: amt, balanceAfter: co.walletBalance, note: `${note} · added by ${admin.name}` } });
      return co;
    });
    refreshAdmin(`/admin/corporates/${id}`, "/admin/corporates");
    return { ok: true, message: `${money(amt)} added. New balance ${money(c.walletBalance)}.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}
