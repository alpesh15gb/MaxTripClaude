"use server";
import { db } from "@/lib/db";
import { ENQUIRY_STATUSES, ENQUIRY_STATUS_LABEL, type EnquiryStatus } from "@/lib/enquiry-options";
import { assertAdmin, errMsg, refreshAdmin } from "../guard";

type R = { ok: boolean; message?: string } | null;
type Note = { at: string; by: string; text: string };

export async function setEnquiryStatusAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id") ?? "");
    const status = String(fd.get("status") ?? "") as EnquiryStatus;
    if (!ENQUIRY_STATUSES.includes(status)) return { ok: false, message: "Unknown status" };
    const e = await db.enquiry.findUnique({ where: { id }, select: { status: true, notes: true } });
    if (!e) return { ok: false, message: "Enquiry not found" };
    if (e.status === status) return { ok: true, message: "No change" };
    const notes = parseNotes(e.notes);
    notes.push({ at: new Date().toISOString(), by: admin.name, text: `Status: ${ENQUIRY_STATUS_LABEL[e.status as EnquiryStatus] ?? e.status} → ${ENQUIRY_STATUS_LABEL[status]}` });
    await db.enquiry.update({ where: { id }, data: { status, notes: JSON.stringify(notes) } });
    refreshAdmin("/admin/enquiries", `/admin/enquiries/${id}`);
    return { ok: true, message: `Marked ${ENQUIRY_STATUS_LABEL[status].toLowerCase()}` };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

export async function addEnquiryNoteAction(_p: R, fd: FormData): Promise<R> {
  try {
    const admin = await assertAdmin();
    const id = String(fd.get("id") ?? "");
    const text = String(fd.get("text") ?? "").trim().slice(0, 1000);
    if (!text) return { ok: false, message: "Write a note first" };
    const e = await db.enquiry.findUnique({ where: { id }, select: { notes: true, status: true } });
    if (!e) return { ok: false, message: "Enquiry not found" };
    const notes = parseNotes(e.notes);
    notes.push({ at: new Date().toISOString(), by: admin.name, text });
    // Writing the first call note moves a new enquiry on, so the desk sees who still needs a call.
    await db.enquiry.update({ where: { id }, data: { notes: JSON.stringify(notes), ...(e.status === "NEW" ? { status: "CONTACTED" } : {}) } });
    refreshAdmin("/admin/enquiries", `/admin/enquiries/${id}`);
    return { ok: true, message: "Note added" };
  } catch (e) {
    return { ok: false, message: errMsg(e) };
  }
}

function parseNotes(s: string): Note[] {
  try {
    const v = JSON.parse(s);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}
