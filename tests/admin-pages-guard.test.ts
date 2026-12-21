import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { deriveKey } from "@/lib/secret";

// A layout's redirect does not stop its pages from running, so each admin page has to refuse a
// visitor itself, before it reads anything. These tests run every page with no session (and with a
// customer's) against a database that records what is read.

const seen = vi.hoisted(() => ({ reads: [] as string[], token: undefined as string | undefined, user: null as null | { id: string; role: string; active: boolean; credentialsVersion: number } }));

vi.mock("next/headers", () => ({
  cookies: async () => ({ get: (n: string) => (n === "mt_session" && seen.token ? { value: seen.token } : undefined), set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));
vi.mock("@/lib/db", () => ({
  db: new Proxy({}, {
    get: (_t, model: string) => new Proxy({}, {
      get: (_m, op: string) => async () => {
        // Looking up who is signed in is the one read the guard itself needs.
        if (model === "user" && op === "findUnique" && seen.reads.length === 0 && seen.token) {
          seen.reads.push("session");
          return seen.user;
        }
        seen.reads.push(`${model}.${op}`);
        return null;
      },
    }),
  }),
}));

const root = path.resolve(import.meta.dirname, "../src/app/admin/(panel)");
const pages = globSync("**/page.tsx", { cwd: root }).map((p) => p.replaceAll("\\", "/")).sort();
const props = { params: Promise.resolve({ id: "x" }), searchParams: Promise.resolve({}) };

async function outcome(fn: (p: typeof props) => unknown) {
  try {
    await fn(props);
    return "rendered";
  } catch (e) {
    return String((e as { digest?: string }).digest ?? e);
  }
}

beforeEach(() => {
  seen.reads = [];
  seen.token = undefined;
  seen.user = null;
});

describe("admin pages refuse visitors who aren't admins", () => {
  it("finds the admin pages", () => expect(pages.length).toBeGreaterThanOrEqual(17));

  it.each(pages)("%s redirects a signed-out visitor before reading anything", async (p) => {
    const mod = await import(/* @vite-ignore */ path.join(root, p));
    for (const fn of [mod.default, mod.generateMetadata].filter(Boolean)) {
      expect(await outcome(fn)).toMatch(/^NEXT_REDIRECT;.*\/admin\/login/);
    }
    expect(seen.reads).toEqual([]);
  });

  it.each(pages)("%s redirects a signed-in customer", async (p) => {
    const { SignJWT } = await import("jose");
    seen.token = await sessionToken(SignJWT);
    seen.user = { id: "c1", role: "CUSTOMER", active: true, credentialsVersion: 0 };
    const mod = await import(/* @vite-ignore */ path.join(root, p));
    expect(await outcome(mod.default)).toMatch(/^NEXT_REDIRECT;.*\/admin\/login/);
    expect(seen.reads).toEqual(["session"]);
  });

  it("every page's first statement is the check", () => {
    for (const p of pages) {
      const src = readFileSync(path.join(root, p), "utf8").replace(/\r\n/g, "\n");
      expect(src, p).toMatch(/export default async function \w+\([^\n]*\) \{\n  await requireAdmin\(\);/);
    }
  });
});

async function sessionToken(SignJWT: typeof import("jose").SignJWT) {
  return new SignJWT({ uid: "c1", role: "ADMIN", cv: 0 }).setProtectedHeader({ alg: "HS256" }).setExpirationTime("1h").sign(deriveKey("session"));
}
