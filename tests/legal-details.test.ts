import { describe, expect, it } from "vitest";
import { checkLegal } from "@/lib/legal/validate";
import { legalFrom } from "@/lib/legal/seller";

describe("company and legal details", () => {
  it("accepts real-looking numbers and tidies them", () => {
    const r = checkLegal({ legalName: "  Acme  Travels Pvt Ltd ", gstin: "36abcde1234f1z5", pan: "abcde 1234f", cin: "U63040TG2020PTC123456", grievanceEmail: "G@Acme.in", approved: "on" });
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.data).toMatchObject({ legalName: "Acme Travels Pvt Ltd", gstin: "36ABCDE1234F1Z5", pan: "ABCDE1234F", grievanceEmail: "g@acme.in", approved: true });
    }
  });

  it("allows everything empty", () => {
    expect(checkLegal({}).ok).toBe(true);
  });

  it("rejects bad formats and a PAN that doesn't match the GSTIN", () => {
    const bad = checkLegal({ gstin: "36ABCDE1234F1", pan: "ABC", cin: "123", grievanceEmail: "nope" });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(Object.keys(bad.errors).sort()).toEqual(["cin", "grievanceEmail", "gstin", "pan"]);
    const mismatch = checkLegal({ gstin: "36ABCDE1234F1Z5", pan: "ZZZZZ9999Z" });
    expect(mismatch.ok).toBe(false);
  });

  it("accepts an LLPIN", () => {
    expect(checkLegal({ cin: "AAB-1234" }).ok).toBe(true);
  });

  it("prefers what admin saved, then extra.env", () => {
    const env = { SELLER_GSTIN: "36ABCDE1234F1Z5", SELLER_LEGAL_NAME: "From Env Ltd", LEGAL_PAGES_APPROVED: "yes" };
    expect(legalFrom({}, env)).toMatchObject({ legalName: "From Env Ltd", gstin: "36ABCDE1234F1Z5", pan: null, approved: true });
    expect(legalFrom({ "legal.name": "Saved Ltd", "legal.pan": "abcde1234f" }, env)).toMatchObject({ legalName: "Saved Ltd", pan: "ABCDE1234F", gstin: "36ABCDE1234F1Z5" });
    expect(legalFrom({}, {})).toMatchObject({ legalName: null, gstin: null, approved: false });
  });
});
