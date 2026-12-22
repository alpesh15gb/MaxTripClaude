"use server";
import { revalidatePath } from "next/cache";
import { confirmPhone, requestPhoneCode } from "@/lib/otp-login";
import { currentUser } from "@/lib/auth";
import { deleteSavedTraveller } from "@/lib/saved-travellers";

export type PhoneState = { step?: "phone" | "code"; mobile?: string; error?: string; done?: boolean } | undefined;

/** Confirms a mobile number on the signed-in customer's own account. */
export async function phoneAction(_prev: PhoneState, fd: FormData): Promise<PhoneState> {
  const user = await currentUser();
  if (!user || user.role !== "CUSTOMER") return { error: "Please log in again." };
  const mobile = String(fd.get("mobile") ?? "");
  const intent = String(fd.get("intent") ?? "send");
  if (intent === "change") return { step: "phone", mobile };
  if (intent !== "verify") {
    const r = await requestPhoneCode(user.id, mobile);
    return r.ok ? { step: "code", mobile: r.mobile } : { step: "phone", mobile, error: r.error };
  }
  const r = await confirmPhone(user.id, mobile, String(fd.get("code") ?? ""));
  if (!r.ok) return { step: "code", mobile, error: r.error };
  revalidatePath("/account");
  return { done: true };
}

export async function removeSavedTravellerAction(fd: FormData) {
  const user = await currentUser();
  if (!user) return;
  await deleteSavedTraveller(user.id, String(fd.get("id") ?? ""));
  revalidatePath("/account");
}
