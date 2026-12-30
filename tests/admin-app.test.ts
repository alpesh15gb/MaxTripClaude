import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import AdminAppLayout from "@/app/admin/layout";
import { GET } from "@/app/admin/app.webmanifest/route";

afterEach(() => vi.unstubAllEnvs());

describe("installing the admin panel as an app", () => {
  it.each(["", "/my-desk"])("names the manifest at the panel's own address (%s)", async (path) => {
    vi.stubEnv("ADMIN_PATH", path);
    const base = path || "/admin";
    // In the layout itself: from a page's metadata, Next.js can send it in <body>, where Chrome doesn't look.
    expect(renderToStaticMarkup(createElement(AdminAppLayout, null, "x"))).toContain(`<link rel="manifest" href="${base}/app.webmanifest"/>`);
    const m = await GET().json();
    expect(m).toMatchObject({ id: base, scope: base, start_url: `${base}/chats`, display: "standalone" });
    for (const i of m.icons) expect(existsSync(`public${i.src}`), i.src).toBe(true);
    expect(m.icons.map((i: { purpose: string }) => i.purpose)).toContain("maskable");
  });
  it("the notification pictures exist", () => {
    for (const [, src] of readFileSync("public/sw.js", "utf8").matchAll(/"(\/brand\/[^"]+)"/g)) expect(existsSync(`public${src}`), src).toBe(true);
  });
});
