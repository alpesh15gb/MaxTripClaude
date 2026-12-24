import { PrismaClient } from "@prisma/client";
import { SECRET_FIELDS, open, openTravellers, seal, sealTravellers } from "./traveller-crypto.mjs";

// Passport details and birth dates are encrypted on their way into the database and opened when a page or a
// supplier request reads them, so the rest of the app works with plain values and can't forget to.
// To search for them, or compare a stored value in a `where`, is not possible: the stored text is different every time.

type Row = Record<string, unknown>;
const lockBooking = (d: unknown) => {
  const row = d as Row;
  return row && typeof row.travellers === "string" ? { ...row, travellers: sealTravellers(row.travellers) } : d;
};
const lockSaved = (d: unknown) => {
  const row = { ...(d as Row) };
  for (const f of SECRET_FIELDS) if (typeof row[f] === "string") row[f] = seal(f, row[f]);
  return row;
};

/** Locks whatever a write carries: `data` (one row or many), or `create` and `update` of an upsert. */
const locking =
  (lock: (d: unknown) => unknown) =>
  ({ args, query }: { args: unknown; query: (a: never) => Promise<unknown> }) => {
    const a = { ...(args as Row) };
    for (const k of ["data", "create", "update"]) if (a[k] && typeof a[k] === "object") a[k] = Array.isArray(a[k]) ? a[k].map(lock) : lock(a[k]);
    return query(a as never);
  };
const writes = (lock: (d: unknown) => unknown) => {
  const w = locking(lock);
  return { create: w, createMany: w, createManyAndReturn: w, update: w, updateMany: w, updateManyAndReturn: w, upsert: w };
};

const client = () =>
  new PrismaClient().$extends({
    name: "traveller-details",
    query: { booking: writes(lockBooking) as object, savedTraveller: writes(lockSaved) as object },
    result: {
      booking: { travellers: { needs: { travellers: true }, compute: (b: { travellers: string }) => openTravellers(b.travellers) } },
      savedTraveller: {
        dob: { needs: { dob: true }, compute: (t: { dob: string | null }) => open("dob", t.dob) },
        passportNo: { needs: { passportNo: true }, compute: (t: { passportNo: string | null }) => open("passportNo", t.passportNo) },
        passportExpiry: { needs: { passportExpiry: true }, compute: (t: { passportExpiry: string | null }) => open("passportExpiry", t.passportExpiry) },
      },
    },
  }) as unknown as PrismaClient;

const g = globalThis as unknown as { prisma?: PrismaClient };
export const db = g.prisma ?? client();
if (process.env.NODE_ENV !== "production") g.prisma = db;
