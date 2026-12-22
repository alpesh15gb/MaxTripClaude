// PayGlocal hosted-checkout adapter (pay-collect / redirect flow).
// Request body: JWE encrypted with PayGlocal's public cert. Header x-gl-token-external: RS256 JWS over a
// SHA-256 digest of the JWE, signed with the merchant private key. See docs/payglocal-api.md.
import { CompactEncrypt, CompactSign, compactVerify, importPKCS8, importSPKI, importX509 } from "jose";
import { createHash, createPrivateKey } from "node:crypto";
import { readFileSync } from "node:fs";
import { RejectedCallback, type GatewayStatus, type InitiateInput, type InitiateResult, type PaymentGateway } from "./types";

const cfg = () => ({
  // Never assumed: a missing address once meant PayGlocal's test server.
  base: (process.env.PAYGLOCAL_BASE_URL || "").trim().replace(/\/+$/, ""),
  mid: process.env.PAYGLOCAL_MERCHANT_ID || "",
  privateKid: process.env.PAYGLOCAL_PRIVATE_KID || "",
  publicKid: process.env.PAYGLOCAL_PUBLIC_KID || "",
  privatePath: process.env.PAYGLOCAL_PRIVATE_KEY_PATH || "./keys/merchant_private.pem",
  publicPath: process.env.PAYGLOCAL_PUBLIC_KEY_PATH || "./keys/payglocal_public.pem",
});

async function loadPublicKey(alg: string) {
  const pem = process.env.PAYGLOCAL_PUBLIC_KEY_PEM || readFileSync(cfg().publicPath, "utf8");
  return pem.includes("BEGIN CERTIFICATE") ? importX509(pem, alg) : importSPKI(pem, alg);
}
async function loadPrivateKey() {
  const pem = process.env.PAYGLOCAL_PRIVATE_KEY_PEM || readFileSync(cfg().privatePath, "utf8");
  // Accept PKCS#1 ("BEGIN RSA PRIVATE KEY") as well as PKCS#8.
  const pkcs8 = pem.includes("BEGIN RSA PRIVATE KEY")
    ? createPrivateKey(pem).export({ type: "pkcs8", format: "pem" }).toString()
    : pem;
  return importPKCS8(pkcs8, "RS256");
}

/** Build the encrypted body and JWS token for a PayGlocal API call. */
export async function signedRequest(payload: unknown) {
  const c = cfg();
  const iat = String(Date.now());
  const exp = 300000; // validity window in ms, per PayGlocal sample code
  const jwe = await new CompactEncrypt(new TextEncoder().encode(JSON.stringify(payload)))
    .setProtectedHeader({ alg: "RSA-OAEP-256", enc: "A128CBC-HS256", iat, exp, kid: c.publicKid, "issued-by": c.mid })
    .encrypt(await loadPublicKey("RSA-OAEP-256"));
  const digest = createHash("sha256").update(jwe).digest("base64");
  const jws = await new CompactSign(new TextEncoder().encode(JSON.stringify({ digest, digestAlgorithm: "SHA-256", exp, iat })))
    .setProtectedHeader({ alg: "RS256", kid: c.privateKid, "x-gl-merchantId": c.mid, "issued-by": c.mid, "is-digested": "true", "x-gl-enc": "true" })
    .sign(await loadPrivateKey());
  return { jwe, jws };
}

class PayglocalError extends Error {
  constructor(message: string, public httpStatus: number) {
    super(message);
  }
}
// No answer may hang a checkout, and a signed request never follows a redirect somewhere else.
const limits = () => ({ cache: "no-store" as const, redirect: "error" as const, signal: AbortSignal.timeout(20_000) });

async function call<T>(path: string, payload: unknown): Promise<T> {
  const c = cfg();
  if (!c.base) throw new Error("PAYGLOCAL_BASE_URL is not set");
  const { jwe, jws } = await signedRequest(payload);
  const res = await fetch(`${c.base}${path}`, {
    method: "POST",
    headers: { "Content-Type": "text/plain", "x-gl-token-external": jws, "x-gl-merchantid": c.mid, "x-gl-kid": c.privateKid },
    body: jwe,
    ...limits(),
  });
  const json = (await res.json().catch(() => ({}))) as T & { errorDetails?: { message?: string }[]; reasonCode?: string; message?: string };
  if (!res.ok) throw new PayglocalError(json?.errorDetails?.[0]?.message || json?.message || `PayGlocal ${res.status} ${json?.reasonCode ?? ""}`, res.status);
  return json;
}

export function mapStatus(s?: string): GatewayStatus {
  if (s === "SENT_FOR_CAPTURE") return "SUCCESS";
  if (s === "SENT_FOR_REFUND" || s === "REFUNDED") return "REFUNDED";
  if (!s || ["INPROGRESS", "CREATED", "AUTHORIZED"].includes(s)) return "PENDING";
  return "FAILED";
}

export const payglocal: PaymentGateway = {
  name: "PAYGLOCAL",
  async initiate(i: InitiateInput): Promise<InitiateResult> {
    const [firstName, ...rest] = i.customer.name.trim().split(/\s+/);
    const res = await call<{ gid: string; status: string; data?: { redirectUrl?: string; statusUrl?: string } }>("/gl/v1/payments/initiate/paycollect", {
      merchantTxnId: i.merchantTxnId,
      merchantUniqueId: `${i.merchantTxnId}U${Date.now()}`.slice(0, 40),
      paymentData: {
        totalAmount: i.amount.toFixed(2),
        txnCurrency: "INR",
        billingData: {
          firstName,
          lastName: rest.join(" ") || firstName,
          emailId: i.customer.email,
          callingCode: "+91",
          phoneNumber: i.customer.phone.replace(/\D/g, "").slice(-10),
          addressCountry: "IND",
        },
      },
      riskData: i.riskData,
      merchantCallbackURL: i.callbackUrl,
    });
    if (!res.data?.redirectUrl) throw new Error("PayGlocal did not return a redirect URL");
    return { redirectUrl: res.data.redirectUrl, gid: res.gid, statusUrl: res.data.statusUrl, raw: res };
  },

  async verifyCallback(form) {
    const token = String(form.get("x-gl-token") ?? "");
    if (!token) throw new RejectedCallback("Missing x-gl-token");
    const publicKey = await loadPublicKey("RS256"); // a missing key file is our problem, not a bad token
    let p: { merchantTxnId: string; gid: string; status: string; amount?: string; paymentMethod?: string };
    try {
      const { payload } = await compactVerify(token, publicKey, { algorithms: ["RS256"] });
      p = JSON.parse(new TextDecoder().decode(payload));
    } catch (e) {
      throw new RejectedCallback(`PayGlocal token signature did not check out: ${(e as Error).message}`);
    }
    return { provider: "PAYGLOCAL", merchantTxnId: p.merchantTxnId, gid: p.gid, status: mapStatus(p.status), amount: p.amount ? Number(p.amount) : undefined, method: p.paymentMethod, raw: p };
  },

  async status(ref) {
    // statusUrl from initiate is pre-signed; fall back to the signed status endpoint.
    if (ref.statusUrl) {
      const res = await fetch(ref.statusUrl, limits());
      const json = (await res.json()) as { status?: string; data?: { status?: string } };
      return { status: mapStatus(json.data?.status ?? json.status), raw: json };
    }
    const c = cfg();
    const id = ref.gid || ref.merchantTxnId;
    const { jws } = await signedRequest({ gid: id });
    const res = await fetch(`${c.base}/gl/v1/payments/${id}/status`, {
      headers: { "x-gl-token-external": jws, "x-gl-merchantid": c.mid, "x-gl-kid": c.privateKid },
      ...limits(),
    });
    const json = (await res.json()) as { status?: string; data?: { status?: string } };
    return { status: mapStatus(json.data?.status ?? json.status), raw: json };
  },

  async refund(gid, amount) {
    let res: { status?: string; data?: { status?: string } };
    try {
      res = await call(`/gl/v1/payments/${gid}/refund`, {
        merchantTxnId: `RF${Date.now()}`,
        refundType: amount ? "P" : "F",
        paymentData: amount ? { totalAmount: amount.toFixed(2), txnCurrency: "INR" } : undefined,
      });
    } catch (e) {
      if (e instanceof PayglocalError && e.httpStatus < 500) return { ok: false, raw: { reason: e.message } };
      throw e;
    }
    return { ok: mapStatus(res.data?.status ?? res.status) === "REFUNDED", raw: res };
  },
};
