import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Airline logos by IATA code, fetched once from Aviasales' public logo service (pics.avs.io) and kept
// in memory and on disk, so pages never wait on the logo host. A missing logo answers 404 and the page
// shows the airline's code instead.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Hit = { png: Buffer; at: number } | { missing: true; at: number };
const g = globalThis as unknown as { __mtLogos?: Map<string, Hit> };
const memo = (g.__mtLogos ??= new Map());
const MISSING_RETRY_MS = 6 * 3600_000;
const dir = () => process.env.LOGO_CACHE_DIR || path.join(process.cwd(), ".cache", "airline-logos");
const source = (code: string) => (process.env.AIRLINE_LOGO_URL || "https://pics.avs.io/160/160/{code}.png").replace("{code}", code);

const png = (buf: Buffer) =>
  new Response(new Uint8Array(buf), { headers: { "content-type": "image/png", "cache-control": "public, max-age=604800, stale-while-revalidate=2592000" } });
const missing = () => new Response("", { status: 404, headers: { "cache-control": "public, max-age=21600" } });

async function fetchLogo(code: string): Promise<Buffer | null> {
  try {
    const res = await fetch(source(code), { signal: AbortSignal.timeout(6000) });
    if (!res.ok || !/^image\//.test(res.headers.get("content-type") || "image/png")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    // Real logos are a few kilobytes; a near-empty answer is a placeholder.
    return buf.length > 300 && buf.length < 500_000 ? buf : null;
  } catch {
    return null;
  }
}

export async function GET(_req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  if (!/^[A-Z0-9]{2}$/.test(code)) return missing();
  const hit = memo.get(code);
  if (hit && "png" in hit) return png(hit.png);
  if (hit && Date.now() - hit.at < MISSING_RETRY_MS) return missing();
  const file = path.join(dir(), `${code}.png`);
  const disk = await readFile(file).catch(() => null);
  if (disk) {
    memo.set(code, { png: disk, at: Date.now() });
    return png(disk);
  }
  const buf = await fetchLogo(code);
  if (!buf) {
    memo.set(code, { missing: true, at: Date.now() });
    return missing();
  }
  memo.set(code, { png: buf, at: Date.now() });
  await mkdir(dir(), { recursive: true }).then(() => writeFile(file, buf)).catch(() => {});
  return png(buf);
}
