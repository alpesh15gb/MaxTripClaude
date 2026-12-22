"use server";
// Tour package and visa enquiry forms.
import { currentUser } from "@/lib/auth";
import { allowEnquiry, createEnquiry, TOO_MANY_ENQUIRIES, type EnquiryResult } from "@/lib/enquiry";
import { callerAddress } from "@/lib/rate-limit";

export type EnquiryState = (EnquiryResult & { values?: Record<string, string> }) | undefined;

export async function sendEnquiry(_prev: EnquiryState, form: FormData): Promise<EnquiryState> {
  const values: Record<string, string> = {};
  for (const [k, v] of form.entries()) if (typeof v === "string") values[k] = v;
  // Bots fill every field; people never see this one.
  if (values.website) return { ok: true, ref: "MP000000", kind: values.kind === "VISA" ? "VISA" : "TOUR" };
  const ip = (await callerAddress()) ?? "local";
  if (!allowEnquiry(ip)) return { ok: false, errors: {}, message: TOO_MANY_ENQUIRIES, values };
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
