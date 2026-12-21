// Production build for Vercel (or any host with a Postgres database).
// Local dev keeps using prisma/schema.prisma with SQLite. Here we derive a Postgres copy of
// that schema, generate the client from it, sync the tables, then run `next build`. Demo data is
// loaded into an empty database only when ALLOW_SEED=true is set.
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const run = (cmd, env = {}) => execSync(cmd, { stdio: "inherit", env: { ...process.env, ...env } });

// Vercel's Neon integration may add a prefix to its variables (e.g. MAX_DATABASE_URL), so find
// the pooled URL and its direct (unpooled) partner by name rather than assuming DATABASE_URL.
const isPg = (v) => /^postgres(ql)?:\/\//.test(v ?? "");
const urlKey = ["DATABASE_URL", ...Object.keys(process.env).filter((k) => k.endsWith("_DATABASE_URL")).sort()].find((k) =>
  isPg(process.env[k]),
);
if (!urlKey) {
  console.error("vercel-build: no postgres:// DATABASE_URL (or <PREFIX>_DATABASE_URL) is set. Connect a Postgres store.");
  process.exit(1);
}
const prefix = urlKey.slice(0, -"DATABASE_URL".length);
// Schema changes need the direct connection; fall back to the pooled URL when there is none.
const directKey =
  [`${prefix}DATABASE_URL_UNPOOLED`, `${prefix}POSTGRES_URL_NON_POOLING`, "DIRECT_URL"].find((k) => isPg(process.env[k])) ?? urlKey;
const directUrl = process.env[directKey];
console.log(`vercel-build: using ${urlKey} (direct: ${directKey})`);

const schema = readFileSync("prisma/schema.prisma", "utf8").replace(
  /datasource db \{[^}]*\}/,
  `datasource db {\n  provider  = "postgresql"\n  url       = env("${urlKey}")\n  directUrl = env("${directKey}")\n}`,
);
mkdirSync("prisma/postgres", { recursive: true });
writeFileSync("prisma/postgres/schema.prisma", schema);

const S = "--schema prisma/postgres/schema.prisma";
run(`npx prisma generate ${S}`);
run(`npx prisma db push ${S} --skip-generate`);

// Seed only when asked to, and only when the database has no users yet. The seed script wipes data.
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient({ datasourceUrl: directUrl });
const users = await db.user.count();
await db.$disconnect();
if (process.env.ALLOW_SEED === "true" && (users === 0 || process.env.FORCE_SEED === "1")) {
  console.log("vercel-build: seeding demo data");
  run("npx tsx prisma/seed.ts", { NODE_ENV: "production", [urlKey]: directUrl, [directKey]: directUrl });
} else {
  console.log(`vercel-build: database has ${users} users; demo data not loaded${users === 0 ? " (set ALLOW_SEED=true to load it)" : ""}`);
}

run("npx next build");
