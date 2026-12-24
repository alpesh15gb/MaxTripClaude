import { globSync, readdirSync, readFileSync, statSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { adminBase, adminHref, adminPageFor, TAKEN } from "@/lib/admin/path";
import { adminNext } from "@/lib/admin/next";
import { middleware } from "@/middleware";

const go = (path: string) => middleware(new NextRequest(`https://maxtravel.in${path}`));
const sentTo = (path: string) => {
  const to = go(path).headers.get("x-middleware-rewrite");
  return to && to.replace("https://maxtravel.in", "");
};

afterEach(() => vi.unstubAllEnvs());

describe("the admin panel's address", () => {
  it("is /admin unless a usable one is set", () => {
    for (const raw of [undefined, "", " ", "/", "/a", "/Desk", "/my desk", "/a/b", "//evil.test", "/../x", "/admin", "/login", "/flights", "/api"]) expect(adminBase(raw), String(raw)).toBe("/admin");
    for (const raw of ["/my-desk", "my-desk", " /my-desk/ "]) expect(adminBase(raw), raw).toBe("/my-desk");
  });

  it("knows every address the site uses", () => {
    const dirs = (d: string) => readdirSync(d).filter((n) => statSync(`${d}/${n}`).isDirectory() && /^[a-z0-9-]+$/.test(n));
    const used = [...dirs("src/app"), ...dirs("src/app/(site)"), ...dirs("public")].filter((n) => n !== "admin" && n !== "actions");
    expect([...TAKEN].sort()).toEqual([...new Set(used)].sort());
    const script = readFileSync("deploy/vps/maxtravel-docker.sh", "utf8").match(/^ {4}(about\|[a-z|-]+)\) return 1/m)?.[1].split("|");
    expect(script).toEqual(TAKEN);
  });

  it("changes nothing while it isn't set", () => {
    expect(sentTo("/admin/login")).toBeNull();
    expect(adminHref("/admin/bookings?status=ATTENTION")).toBe("/admin/bookings?status=ATTENTION");
  });

  it("answers at the private address and hides /admin", () => {
    vi.stubEnv("ADMIN_PATH", "/my-desk");
    expect(adminHref("/admin")).toBe("/my-desk");
    expect(adminHref("/admin?range=7")).toBe("/my-desk?range=7");
    expect(sentTo("/my-desk")).toBe("/admin");
    expect(sentTo("/my-desk/bookings/b1?tab=a")).toBe("/admin/bookings/b1?tab=a");
    for (const p of ["/admin", "/admin/", "/admin/login?next=/x", "/admin/bookings/x.js", "/%61dmin/login", "/admin%2Flogin"]) {
      expect(sentTo(p), p).toMatch(/^\/no-such-page\/?$/);
      expect(go(p).headers.get("x-robots-tag"), p).toBeNull();
    }
    for (const p of ["/", "/flights", "/my-desks", "/administrator", "/corporate/login"]) expect(sentTo(p), p).toBeNull();
    expect(adminPageFor("/%")).toBeNull();
  });

  it("sends an admin only to admin pages after signing in", () => {
    vi.stubEnv("ADMIN_PATH", "/my-desk");
    expect(adminNext("/my-desk/bookings?q=1")).toBe("/my-desk/bookings?q=1");
    for (const n of ["", "/admin/bookings", "/my-desk/login", "/my-desks", "//evil.test", "/trips"]) expect(adminNext(n), n).toBe("/my-desk");
  });

  it("is used by every link: no /admin address is written straight into the code", () => {
    const allowed = /adminHref\(|refreshAdmin\(|revalidatePath\(/;
    for (const f of globSync("src/**/*.{ts,tsx}").map((p) => p.replaceAll("\\", "/"))) {
      if (["src/lib/admin/path.ts", "src/components/admin/admin-path.tsx", "src/components/admin/shell.tsx", "src/middleware.ts"].includes(f)) continue;
      const code = readFileSync(f, "utf8");
      for (const line of code.split("\n")) if (/["'`}]\/admin(?![\w-])/.test(line)) expect(line, f).toMatch(allowed);
      // In the browser there is no ADMIN_PATH, so the server's helper would quietly say /admin.
      if (/^\s*["']use client["']/.test(code)) expect(code, f).not.toContain("@/lib/admin/path");
    }
  });
});
