// Sandbox gateway: sends the shopper to MaxTravel's own test payment page (/pay/sandbox/[txn]),
// which posts a signed token back to the same callback route PayGlocal uses. No money moves.
import { SignJWT, jwtVerify } from "jose";
import type { PaymentGateway } from "./types";
import { db } from "@/lib/db";

const key = () => new TextEncoder().encode(process.env.AUTH_SECRET || "dev-secret-dev-secret-dev-secret-123");

export async function signSandboxToken(p: { merchantTxnId: string; status: string; amount: number; method: string }) {
  return new SignJWT({ ...p, gid: `SBX${p.merchantTxnId}` }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m").sign(key());
}

export const mockGateway: PaymentGateway = {
  name: "MOCK",
  async initiate(i) {
    return { redirectUrl: `/pay/sandbox/${i.merchantTxnId}`, gid: `SBX${i.merchantTxnId}` };
  },
  async verifyCallback(form) {
    const token = String(form.get("x-gl-token") ?? "");
    const { payload } = await jwtVerify(token, key());
    const p = payload as unknown as { merchantTxnId: string; gid: string; status: string; amount: number; method: string };
    return {
      merchantTxnId: p.merchantTxnId,
      gid: p.gid,
      status: p.status === "SENT_FOR_CAPTURE" ? "SUCCESS" : "FAILED",
      amount: p.amount,
      method: p.method,
      raw: p,
    };
  },
  async status(ref) {
    const p = await db.payment.findUnique({ where: { merchantTxnId: ref.merchantTxnId } });
    const s = p?.status;
    return { status: s === "SUCCESS" ? "SUCCESS" : s === "FAILED" ? "FAILED" : s === "REFUNDED" ? "REFUNDED" : "PENDING" };
  },
  async refund() {
    return { ok: true };
  },
};
