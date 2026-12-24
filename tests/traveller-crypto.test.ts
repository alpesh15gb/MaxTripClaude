import { execFileSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { db } from "@/lib/db";
import { lockOldDetails } from "@/lib/lock-details";
import { clearTravellerIds } from "@/lib/retention";
import { currentMark, keyring, open, openTravellers, seal, sealTravellers } from "@/lib/traveller-crypto.mjs";

const raw = new PrismaClient(); // sees what is really stored
const KEY = "a-data-key-for-the-tests-a-data-key-for-the-tests";
const person = { type: "ADULT", title: "Ms", firstName: "Asha", lastName: "Rao", nationality: "Indian", dob: "1990-01-01", passportNo: "Z1234567", passportExpiry: "2031-01-01" };
const PEOPLE = JSON.stringify([person]);
const stored = async (id: string) => (await raw.booking.findUniqueOrThrow({ where: { id } })).travellers;
const make = (client: PrismaClient, ref: string, over: object = {}) => client.booking.create({ data: { ref, product: "FLIGHT", title: "T", travellers: PEOPLE, ...over } });
const cli = (mode: string, env: object = {}) => execFileSync("node", ["scripts/traveller-data.mjs", mode], { env: { ...process.env, ...env }, encoding: "utf8", stdio: "pipe" });

afterEach(() => vi.unstubAllEnvs());

describe("encrypting passport details", () => {
  it("opens what it locked, and refuses a changed or moved value", () => {
    const s = seal("passportNo", "Z1234567");
    expect(s).not.toContain("Z1234567");
    expect(seal("passportNo", "Z1234567")).not.toBe(s);
    expect(open("passportNo", s)).toBe("Z1234567");
    expect(() => open("dob", s)).toThrow();
    expect(() => open("passportNo", s.slice(0, -2) + (s.endsWith("AA") ? "BB" : "AA"))).toThrow();
    expect(openTravellers(sealTravellers(PEOPLE))).toBe(PEOPLE);
    expect(sealTravellers("[]")).toBe("[]");
  });

  it("keeps them unreadable in the database while the app sees plain values, however it reads", async () => {
    const b = await make(db, "ENC001");
    expect(b.travellers).toBe(PEOPLE);
    for (const v of ["1990-01-01", "Z1234567", "2031-01-01"]) expect(await stored(b.id)).not.toContain(v);
    expect(await stored(b.id)).toContain("Asha");
    const p = await db.payment.create({ data: { bookingId: b.id, provider: "MOCK", merchantTxnId: "ENC-T1", amount: 1 } });
    expect((await db.payment.findUniqueOrThrow({ where: { id: p.id }, include: { booking: true } })).booking.travellers).toBe(PEOPLE);
    expect((await db.booking.findFirstOrThrow({ where: { id: b.id }, select: { travellers: true } })).travellers).toBe(PEOPLE);
    await db.$transaction(async (tx) => {
      await tx.booking.updateMany({ where: { id: b.id }, data: { travellers: PEOPLE } });
      expect((await tx.booking.findUniqueOrThrow({ where: { id: b.id } })).travellers).toBe(PEOPLE);
    });
    expect(await stored(b.id)).not.toContain("Z1234567");
    await db.booking.update({ where: { id: b.id }, data: { contactName: "Asha" } });
    expect(openTravellers(await stored(b.id))).toBe(PEOPLE);
  });

  it("locks saved travellers too", async () => {
    const u = await db.user.create({ data: { email: "enc@test.test", name: "A", passwordHash: "x" } });
    const t = await db.savedTraveller.create({ data: { userId: u.id, title: "Ms", firstName: "Asha", lastName: "Rao", passportNo: "Z1234567", dob: "1990-01-01" } });
    expect(t).toMatchObject({ passportNo: "Z1234567", dob: "1990-01-01", passportExpiry: null });
    const row = await raw.savedTraveller.findUniqueOrThrow({ where: { id: t.id } });
    expect(row.passportNo).toMatch(/^enc1\./);
    expect(row.dob).toMatch(/^enc1\./);
    expect(row.passportExpiry).toBeNull();
  });

  it("encrypts records from before, once, without making them look changed", async () => {
    await lockOldDetails();
    const old = await make(raw, "ENC002");
    const u = await db.user.create({ data: { email: "enc2@test.test", name: "A", passwordHash: "x" } });
    const saved = await raw.savedTraveller.create({ data: { userId: u.id, title: "Ms", firstName: "O", lastName: "Ld", passportNo: "OLD12345" } });
    expect(await db.booking.findUniqueOrThrow({ where: { id: old.id } })).toMatchObject({ travellers: PEOPLE }); // still readable meanwhile
    expect(await lockOldDetails()).toEqual({ locked: 2, unreadable: 0 });
    expect(await stored(old.id)).not.toContain("Z1234567");
    expect((await raw.savedTraveller.findUniqueOrThrow({ where: { id: saved.id } })).passportNo).toMatch(/^enc1\./);
    const now = await db.booking.findUniqueOrThrow({ where: { id: old.id } });
    expect(now).toMatchObject({ travellers: PEOPLE, updatedAt: old.updatedAt });
    expect(await lockOldDetails()).toEqual({ locked: 0, unreadable: 0 });
  });

  it("moves everything to a new key, and never guesses with the wrong one", async () => {
    const b = await make(db, "ENC003");
    const first = currentMark();
    vi.stubEnv("DATA_ENCRYPTION_KEY", KEY);
    expect(currentMark()).not.toBe(first);
    expect((await lockOldDetails()).locked).toBeGreaterThan(0);
    expect(await stored(b.id)).toContain(currentMark());
    expect((await db.booking.findUniqueOrThrow({ where: { id: b.id } })).travellers).toBe(PEOPLE);

    vi.stubEnv("DATA_ENCRYPTION_KEY", "another-key-another-key-another-key-1");
    const row = await db.booking.findUniqueOrThrow({ where: { id: b.id } }); // the rest of the booking still opens
    expect(row.ref).toBe("ENC003");
    expect(() => row.travellers).toThrow(/another DATA_ENCRYPTION_KEY/);
    const before = await stored(b.id);
    expect((await lockOldDetails()).unreadable).toBeGreaterThan(0);
    await clearTravellerIds(30, Date.now() + 90 * 86400_000);
    expect(await stored(b.id)).toBe(before);
    expect(() => cli("check", { DATA_ENCRYPTION_KEY: "another-key-another-key-another-key-1" })).toThrow();

    vi.stubEnv("DATA_ENCRYPTION_KEY", KEY);
    expect(cli("check")).toMatch(/all readable/);
    expect(() => keyring({ DATA_ENCRYPTION_KEY: "short" })).toThrow(/5 characters/);
  });

  it("decrypts everything for a version from before encryption", async () => {
    vi.stubEnv("DATA_ENCRYPTION_KEY", KEY);
    const b = await make(db, "ENC004");
    expect(cli("open")).toMatch(/records decrypted/);
    expect(await raw.booking.findUniqueOrThrow({ where: { id: b.id } })).toMatchObject({ travellers: PEOPLE, updatedAt: b.updatedAt });
    expect(await raw.booking.count({ where: { travellers: { contains: "enc1." } } })).toBe(0);
    expect(await raw.savedTraveller.count({ where: { passportNo: { startsWith: "enc1." } } })).toBe(0);
    vi.unstubAllEnvs();
    await lockOldDetails();
  });
});
