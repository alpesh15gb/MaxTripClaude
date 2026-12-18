import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, newTotpSecret, openSecret, sealSecret, totpAt, verifyTotp } from "@/lib/totp";

describe("two-step codes", () => {
  it("matches the RFC 6238 test vector", () => {
    // Secret "12345678901234567890" at 59 seconds gives 94287082 (8 digits) -> 287082 for 6 digits.
    const secret = base32Encode(Buffer.from("12345678901234567890"));
    expect(totpAt(secret, 59_000, 30, 8)).toBe("94287082");
    expect(totpAt(secret, 59_000)).toBe("287082");
  });

  it("accepts the code either side of now and rejects others", () => {
    const s = newTotpSecret();
    const now = Date.now();
    expect(verifyTotp(s, totpAt(s, now), now)).toBe(true);
    expect(verifyTotp(s, totpAt(s, now - 30_000), now)).toBe(true);
    expect(verifyTotp(s, totpAt(s, now - 120_000), now)).toBe(false);
    expect(verifyTotp(s, "12345", now)).toBe(false);
  });

  it("round-trips base32 and keeps the stored secret encrypted", () => {
    const s = newTotpSecret();
    expect(base32Encode(base32Decode(s))).toBe(s);
    const sealed = sealSecret(s);
    expect(sealed).not.toContain(s);
    expect(openSecret(sealed)).toBe(s);
  });
});

describe("password sign-in lock", () => {
  it("locks an account for 15 minutes after 5 wrong passwords, even with the right one", async () => {
    const { db } = await import("@/lib/db");
    const { hashPassword, signInWithPassword } = await import("@/lib/auth");
    const email = "lock-test@example.com";
    await db.authThrottle.deleteMany();
    await db.user.deleteMany({ where: { email } });
    await db.user.create({ data: { email, name: "Lock Test", role: "CUSTOMER", passwordHash: await hashPassword("right-password") } });
    for (let i = 0; i < 5; i++) expect((await signInWithPassword(email, "wrong")).user).toBeUndefined();
    const r = await signInWithPassword(email, "right-password");
    expect(r.user).toBeUndefined();
    expect(r.error).toMatch(/wait 15 minutes/);
    await db.authThrottle.deleteMany();
    expect((await signInWithPassword(email, "right-password")).user?.email).toBe(email);
  });
});
