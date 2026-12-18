"use server";
// Tour package and visa enquiry forms.
import { headers } from "next/headers";
import { currentUser } from "@/lib/auth";
import { allowEnquiry, createEnquiry, type EnquiryResult } from "@/lib/enquiry";

export type EnquiryState = (EnquiryResult & { values?: Record<string, string> }) | undefined;

export async function sendEnquiry(_prev: EnquiryState, form: FormData): Promise<EnquiryState> {
  const values: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") values[k] = v;
  // Bots fill every field; people never see this one.
  if (values.website) return { ok: true, ref: "MP000000", kind: values.kind === "VISA" ? "VISA" : "TOUR" };
  const h = await headers();
  const ip = (h.get("x-forwarded-for")?.split(",")[0] || h.get("x-real-ip") || "local").trim();
  if (!allowEnquiry(ip)) return { ok: false, errors: {}, message: "You've sent a few enquiries already. Please call us and we'll help straight away.", values };
  const user = await currentUser().catch(() => null);
  const raw: Record<string, unknown> = { ...values, flexible: values.flexible === "on", flights: values.flights === "on" };
  try {
    const res = await createEnquiry(raw, { ip, userId: user?.id ?? null });
    return res.ok ? res : { ...res, values };
  } catch (e) {
    console.error("[enquiry]", e);
    return { ok: false, errors: {}, message: "We couldn't send that just now. Please try again or call us.", values };
  }
}
