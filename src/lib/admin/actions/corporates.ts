"use server";
import { db } from "@/lib/db";
import { emailEnabled } from "@/lib/email";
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
    const c = await db.$transaction(async (tx) => {
      const old = await tx.company.findUniqueOrThrow({ where: { id } });
      await audit(tx, admin, "company-status", `${old.name} (${id})`, { status: old.status }, { status });
      return tx.company.update({ where: { id }, data: { status } });
    });
    refreshAdmin(`/admin/corporates/${id}`, "/admin/corporates");
    return { ok: true, message: status === "ACTIVE" ? `${c.name} is approved — their team can book now.` : status === "SUSPENDED" ? `${c.name} is suspended. Nobody there can make new bookings.` : `${c.name} moved back to pending.` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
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
