import "server-only";
/**
 * A search that ignores capitals. PostgreSQL (the live site) tells them apart unless asked not to; SQLite
 * (development) already ignores them and doesn't know the option, which is why its types need the cast.
 */
export const has = (q: string) => ({ contains: q, ...(/^postgres/.test(process.env.DATABASE_URL ?? "") ? { mode: "insensitive" } : {}) }) as { contains: string };
