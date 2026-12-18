"use server";
import { redirect } from "next/navigation";
import { createSession } from "@/lib/auth";
import { requestLoginOtp, verifyLoginOtp } from "@/lib/otp-login";

export type OtpState = { step: "phone" | "code"; mobile?: string; error?: string; notice?: string } | undefined;

function safeNext(v: FormDataEntryValue | null) {
  const s = typeof v === "string" ? v : "";
  return s.startsWith("/") && !s.startsWith("//") && !s.startsWith("/\\") ? s : null;
}

export async function otpAction(prev: OtpState, fd: FormData): Promise<OtpState> {
  const intent = String(fd.get("intent") ?? "send");
  const mobile = String(fd.get("mobile") ?? prev?.mobile ?? "");
  if (intent === "send" || intent === "resend") {
    const r = await requestLoginOtp(mobile);
    if (!r.ok) return { step: intent === "resend" ? "code" : "phone", mobile, error: r.error };
    return { step: "code", mobile: r.mobile, notice: `If ${r.mobile.replace(/(\d{5})(\d{5})/, "$1 $2")} is on a MaxTravel account, we've sent it a 6-digit code.` };
  }
  if (intent === "change") return { step: "phone", mobile };
  const r = await verifyLoginOtp(mobile, String(fd.get("code") ?? ""));
  if (!r.user) return { step: "code", mobile, error: r.error };
  await createSession({ uid: r.user.id, role: "CUSTOMER", cid: null });
  redirect(safeNext(fd.get("next")) ?? "/");
}
