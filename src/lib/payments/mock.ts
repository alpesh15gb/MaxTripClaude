// Sandbox gateway: sends the shopper to MaxTravel's own test payment page (/pay/sandbox/[txn]),
// which posts a signed token back to the same callback route PayGlocal uses. No money moves.
// Each token carries a one-time value kept on the payment, so it works once and only for that payment.
import { randomBytes } from "node:crypto";
import { SignJWT, jwtVerify } from "jose";
import { RejectedCallback, type PaymentGateway } from "./types";
import { db } from "@/lib/db";
import { deriveKey } from "@/lib/secret";

const key = () => deriveKey("sandbox");

export async function signSandboxToken(p: { merchantTxnId: string; status: string; amount: number; method: string }) {
  const nonce = randomBytes(24).toString("base64url");
  await db.payment.updateMany({ where: { merchantTxnId: p.merchantTxnId, provider: "MOCK" }, data: { nonce } });
  return new SignJWT({ ...p, nonce, gid: `SBX${p.merchantTxnId}` }).setProtectedHeader({ alg: "HS256" }).setIssuedAt().setExpirationTime("10m").sign(key());
}

export const mockGateway: PaymentGateway = {
  name: "MOCK",
  async initiate(i) {
    return { redirectUrl: `/pay/sandbox/${i.merchantTxnId}`, gid: `SBX${i.merchantTxnId}` };
  },
  async verifyCallback(form) {
    const token = String(form.get("x-gl-token") ?? "");
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"] }).catch(() => {
      throw new RejectedCallback("Sandbox token signature did not match");
    });
    const p = payload as unknown as { merchantTxnId: string; nonce: string; gid: string; status: string; amount: number; method: string };
    if (!p.nonce || !p.merchantTxnId) throw new RejectedCallback("Sandbox token is incomplete");
    const used = await db.payment.updateMany({ where: { merchantTxnId: p.merchantTxnId, provider: "MOCK", nonce: p.nonce }, data: { nonce: null } });
    if (used.count !== 1) throw new RejectedCallback("Sandbox token was already used");
    return {
      provider: "MOCK",
      merchantTxnId: p.merchantTxnId,
      gid: p.gid,
      status: p.status === "SENT_FOR_CAPTURE" ? "SUCCESS" : "FAILED",
      amount: p.amount,
      method: p.method,
      raw: { merchantTxnId: p.merchantTxnId, status: p.status, amount: p.amount },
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
