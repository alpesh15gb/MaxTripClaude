import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";

describe("airline logo route", () => {
  beforeAll(() => {
    process.env.LOGO_CACHE_DIR = mkdtempSync(path.join(tmpdir(), "logos-"));
  });

  it("fetches a logo once, then serves it from cache; a missing one answers 404", async () => {
    const png = new Uint8Array(2000).fill(7);
    const fetchMock = vi.fn(async (url: string) =>
      url.includes("/6E.png") ? new Response(png, { headers: { "content-type": "image/png" } }) : new Response("", { status: 404 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const { GET } = await import("@/app/airline-logo/[code]/route");
    const get = (code: string) => GET(new Request("http://x"), { params: Promise.resolve({ code }) });
    const a = await get("6e");
    expect(a.status).toBe(200);
    expect(a.headers.get("content-type")).toBe("image/png");
    expect((await a.arrayBuffer()).byteLength).toBe(2000);
    await get("6E");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect((await get("ZZ")).status).toBe(404);
    expect((await get("ZZ")).status).toBe(404);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect((await get("../etc")).status).toBe(404);
    vi.unstubAllGlobals();
  });
});
