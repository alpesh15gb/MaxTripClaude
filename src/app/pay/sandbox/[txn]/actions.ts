"use server";
// Sandbox gateway: signs the result token that the hosted page posts back to /api/payments/callback.
import { db } from "@/lib/db";
import { paymentMode, supplierIsLive } from "@/lib/payments";
import { signSandboxToken } from "@/lib/payments/mock";
import { canEditBooking } from "@/app/actions/booking";

const METHODS = ["CARD", "UPI", "NETBANKING"] as const;

export async function sandboxPayAction(merchantTxnId: string, outcome: "success" | "failure", method: string): Promise<{ token?: string; error?: string }> {
  const pay = await db.payment.findUnique({ where: { merchantTxnId: String(merchantTxnId) }, include: { booking: true } });
  // Knowing a transaction id isn't enough: only whoever may pay for this booking gets a token.
  if (!pay || pay.provider !== "MOCK" || paymentMode() !== "MOCK" || supplierIsLive() || !(await canEditBooking(pay.booking))) return { error: "We couldn't find this payment." };
  if (pay.status !== "INITIATED") return { error: pay.status === "SUPERSEDED" ? "Your booking changed after this payment was started. Please go back to checkout and pay again." : "This payment has already been processed." };
  const m = (METHODS as readonly string[]).includes(method) ? method : "CARD";
  const token = await signSandboxToken({
    merchantTxnId: pay.merchantTxnId,
    status: outcome === "success" ? "SENT_FOR_CAPTURE" : "ISSUER_DECLINE",
    amount: pay.amount, // always the server-side amount, never the browser's
    method: m,
  });
  return { token };
}
