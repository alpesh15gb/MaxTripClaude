import { describe, expect, it, beforeAll } from "vitest";
import { generateKeyPairSync, createHash } from "node:crypto";
import { compactDecrypt, compactVerify, importPKCS8, importSPKI, decodeProtectedHeader } from "jose";
import { mapStatus, signedRequest } from "@/lib/payments/payglocal";

// Two throwaway key pairs stand in for PayGlocal's key and the merchant's key.
const pg = generateKeyPairSync("rsa", { modulusLength: 2048 });
const merchant = generateKeyPairSync("rsa", { modulusLength: 2048 });

beforeAll(() => {
  process.env.PAYGLOCAL_MERCHANT_ID = "testmerchant";
  process.env.PAYGLOCAL_PUBLIC_KID = "kid-pub";
  process.env.PAYGLOCAL_PRIVATE_KID = "kid-priv";
  process.env.PAYGLOCAL_PUBLIC_KEY_PEM = pg.publicKey.export({ type: "spki", format: "pem" }).toString();
  process.env.PAYGLOCAL_PRIVATE_KEY_PEM = merchant.privateKey.export({ type: "pkcs1", format: "pem" }).toString();
});

describe("PayGlocal request signing", () => {
  it("encrypts the body for PayGlocal and signs a digest with the merchant key", async () => {
    const payload = { merchantTxnId: "MTX1", paymentData: { totalAmount: "4999.00", txnCurrency: "INR" } };
    const { jwe, jws } = await signedRequest(payload);

    const jweHeader = decodeProtectedHeader(jwe);
    expect(jweHeader).toMatchObject({ alg: "RSA-OAEP-256", enc: "A128CBC-HS256", kid: "kid-pub", "issued-by": "testmerchant" });
    const pgPriv = await importPKCS8(pg.privateKey.export({ type: "pkcs8", format: "pem" }).toString(), "RSA-OAEP-256");
    const { plaintext } = await compactDecrypt(jwe, pgPriv);
    expect(JSON.parse(new TextDecoder().decode(plaintext))).toEqual(payload);

    const merchantPub = await importSPKI(merchant.publicKey.export({ type: "spki", format: "pem" }).toString(), "RS256");
    const v = await compactVerify(jws, merchantPub);
    expect(v.protectedHeader).toMatchObject({ alg: "RS256", kid: "kid-priv", "x-gl-merchantId": "testmerchant", "is-digested": "true" });
    const body = JSON.parse(new TextDecoder().decode(v.payload));
    expect(body.digest).toBe(createHash("sha256").update(jwe).digest("base64"));
    expect(body.digestAlgorithm).toBe("SHA-256");
  });

  it("maps gateway statuses", () => {
    expect(mapStatus("SENT_FOR_CAPTURE")).toBe("SUCCESS");
    expect(mapStatus("INPROGRESS")).toBe("PENDING");
    expect(mapStatus("REFUNDED")).toBe("REFUNDED");
    expect(mapStatus("ISSUER_DECLINE")).toBe("FAILED");
  });
});
