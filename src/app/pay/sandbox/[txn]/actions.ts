"use server";
// Sandbox gateway: signs the result token that the hosted page posts back to /api/payments/callback.
import { db } from "@/lib/db";
import { signSandboxToken } from "@/lib/payments/mock";

const METHODS = ["CARD", "UPI", "NETBANKING"] as const;

export async function sandboxPayAction(merchantTxnId: string, outcome: "success" | "failure", method: string): Promise<{ token?: string; error?: string }> {
  const pay = await db.payment.findUnique({ where: { merchantTxnId: String(merchantTxnId) } });
  if (!pay || pay.provider !== "MOCK") return { error: "We couldn't find this payment." };
  if (pay.status !== "INITIATED") return { error: "This payment has already been processed." };
  const m = (METHODS as readonly string[]).includes(method) ? method : "CARD";
  const token = await signSandboxToken({
    merchantTxnId: pay.merchantTxnId,
    status: outcome === "success" ? "SENT_FOR_CAPTURE" : "ISSUER_DECLINE",
    amount: pay.amount, // always the server-side amount, never the browser's
    method: m,
  });
  return { token };
}
