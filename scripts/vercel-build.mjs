// Production build for Vercel (or any host with a Postgres database).
// Local dev keeps using prisma/schema.prisma with SQLite. Here we derive a Postgres copy of
// that schema, generate the client from it, sync the tables, seed demo data once if the
// database is empty, then run `next build`.
import { execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

const run = (cmd, env = {}) => execSync(cmd, { stdio: "inherit", env: { ...process.env, ...env } });

const url = process.env.DATABASE_URL ?? "";
if (!/^postgres(ql)?:\/\//.test(url)) {
  console.error("vercel-build: DATABASE_URL must be a postgres:// connection string.");
  process.exit(1);
}
// Neon and similar hosts hand out a pooled URL plus a direct one; schema changes need the direct one.
const directUrl =
  process.env.DATABASE_URL_UNPOOLED || process.env.POSTGRES_URL_NON_POOLING || process.env.DIRECT_URL || url;

const schema = readFileSync("prisma/schema.prisma", "utf8").replace(
  /datasource db \{[^}]*\}/,
  'datasource db {\n  provider  = "postgresql"\n  url       = env("DATABASE_URL")\n  directUrl = env("PRISMA_DIRECT_URL")\n}',
);
mkdirSync("prisma/postgres", { recursive: true });
writeFileSync("prisma/postgres/schema.prisma", schema);

const env = { PRISMA_DIRECT_URL: directUrl };
const S = "--schema prisma/postgres/schema.prisma";
run(`npx prisma generate ${S}`, env);
run(`npx prisma db push ${S} --skip-generate`, env);

// Seed only when the database has no users yet. The seed script wipes data, so never re-run it here.
const { PrismaClient } = await import("@prisma/client");
const db = new PrismaClient({ datasourceUrl: directUrl });
const users = await db.user.count();
await db.$disconnect();
if (users === 0 || process.env.FORCE_SEED === "1") {
  console.log("vercel-build: seeding demo data");
  run("npx tsx prisma/seed.ts", { DATABASE_URL: directUrl });
} else {
  console.log(`vercel-build: database already has ${users} users, skipping seed`);
}

run("npx next build");
