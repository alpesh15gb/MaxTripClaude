import "server-only";
import type { Prisma } from "@prisma/client";

type Actor = { id: string; email: string };
type Values = Record<string, unknown>;

const show = (v: unknown) => (v == null || v === "" ? "none" : v instanceof Date ? v.toISOString().slice(0, 10) : String(v)).slice(0, 200);

/** "fee: 199 → 249", for the values that differ. With only one side, all of its values. */
export function changes(before: Values | null, after: Values | null) {
  const keys = Object.keys({ ...before, ...after }).filter((k) => k !== "id" && k !== "createdAt" && k !== "updatedAt");
  return keys
    .filter((k) => !before || !after || (k in after && show(before[k]) !== show(after[k])))
    .map((k) => (before && after ? `${k}: ${show(before[k])} → ${show(after[k])}` : `${k}: ${show((after ?? before)![k])}`))
    .join("; ");
}

/** Records who changed what. Call it with the transaction that makes the change, so neither is saved alone. */
export const audit = (tx: Prisma.TransactionClient, actor: Actor, action: string, subject: string, before: Values | null, after: Values | null) =>
  tx.adminAudit.create({ data: { actorId: actor.id, actorEmail: actor.email, action, detail: `${subject}: ${changes(before, after) || "no change"}`.slice(0, 2000) } });

/** Saves settings (null removes one) together with the record of the change. */
export async function saveSettings(tx: Prisma.TransactionClient, actor: Actor, action: string, subject: string, values: Record<string, string | null>) {
  const old = Object.fromEntries((await tx.setting.findMany({ where: { key: { in: Object.keys(values) } } })).map((s) => [s.key, s.value]));
  for (const [key, value] of Object.entries(values)) {
    if (value === null) await tx.setting.deleteMany({ where: { key } });
    else await tx.setting.upsert({ where: { key }, create: { key, value }, update: { value } });
  }
  await audit(tx, actor, action, subject, old, values);
}
