// Passport details and birth dates in the database, from the command line. deploy/vps/maxtravel-docker.sh runs
// it inside the app's container, which has the database address and the key.
//
//   node scripts/traveller-data.mjs check   stops with an error when some details need a key this server doesn't have
//   node scripts/traveller-data.mjs open    decrypts everything, for going back to a version from before encryption
//                                           (stop the app first; the newer version encrypts it again when it runs)
import { PrismaClient } from "@prisma/client";
import { SECRET_FIELDS, open, openTravellers } from "../src/lib/traveller-crypto.mjs";

const mode = process.argv[2];
if (mode !== "check" && mode !== "open") {
  console.error("Use: node scripts/traveller-data.mjs check|open");
  process.exit(2);
}
const db = new PrismaClient();

/** Every encrypted row, already decrypted. Throws on the first one this server can't read. */
async function readable(tx) {
  const out = [];
  for (const b of await tx.booking.findMany({ where: { travellers: { contains: '":"enc1.' } }, select: { id: true, travellers: true, updatedAt: true } })) {
    const travellers = openTravellers(b.travellers);
    out.push(() => tx.booking.update({ where: { id: b.id }, data: { travellers, updatedAt: b.updatedAt } }));
  }
  for (const t of await tx.savedTraveller.findMany({ where: { OR: SECRET_FIELDS.map((f) => ({ [f]: { startsWith: "enc1." } })) } })) {
    const data = Object.fromEntries(SECRET_FIELDS.map((f) => [f, open(f, t[f])]));
    out.push(() => tx.savedTraveller.update({ where: { id: t.id }, data: { ...data, updatedAt: t.updatedAt } }));
  }
  return out;
}

try {
  if (mode === "check") console.log(`${(await readable(db)).length} records with encrypted details, all readable`);
  else {
    // All or nothing, so a stop halfway leaves the database as it was.
    const n = await db.$transaction(async (tx) => {
      const writes = await readable(tx);
      for (const w of writes) await w();
      return writes.length;
    }, { maxWait: 15_000, timeout: 600_000 });
    console.log(`${n} records decrypted`);
  }
} catch (e) {
  console.error(e.message);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
