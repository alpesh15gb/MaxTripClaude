import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DESTINATION_PHOTOS, photoWidth, unsplashUrl } from "@/lib/site/destination-photos";

// Destination photos, fetched once per size from Unsplash's image host as WebP and kept in memory and
// on disk, so visitors load them from maxtravel.in. If the photo can't be fetched the answer is 404 and
// the card keeps its drawn scenery.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Hit = { webp: Buffer; at: number } | { missing: true; at: number };
const g = globalThis as unknown as { __mtPhotos?: Map<string, Hit> };
const memo = (g.__mtPhotos ??= new Map());
const MISSING_RETRY_MS = 30 * 60_000;
const dir = () => process.env.PHOTO_CACHE_DIR || path.join(process.cwd(), ".cache", "destination-photos");

const ok = (buf: Buffer) =>
  new Response(new Uint8Array(buf), { headers: { "content-type": "image/webp", "cache-control": "public, max-age=2592000, stale-while-revalidate=2592000" } });
const missing = () => new Response("", { status: 404, headers: { "cache-control": "public, max-age=600" } });

async function fetchPhoto(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!res.ok || !/^image\//.test(res.headers.get("content-type") || "")) return null;
    const buf = Buffer.from(await res.arrayBuffer());
    return buf.length > 2_000 && buf.length < 3_000_000 ? buf : null;
  } catch {
    return null;
  }
}

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const code = (await params).code.toUpperCase();
  const photo = DESTINATION_PHOTOS[code];
  if (!photo) return missing();
  const width = photoWidth(new URL(req.url).searchParams.get("w") ?? 800);
  const key = `${code}-${width}`;
  const hit = memo.get(key);
  if (hit && "webp" in hit) return ok(hit.webp);
  if (hit && Date.now() - hit.at < MISSING_RETRY_MS) return missing();
  const file = path.join(dir(), `${key}.webp`);
  const disk = await readFile(file).catch(() => null);
  if (disk) {
    memo.set(key, { webp: disk, at: Date.now() });
    return ok(disk);
  }
  const buf = await fetchPhoto(unsplashUrl(photo.image, width));
  if (!buf) {
    memo.set(key, { missing: true, at: Date.now() });
    return missing();
  }
  memo.set(key, { webp: buf, at: Date.now() });
  await mkdir(dir(), { recursive: true }).then(() => writeFile(file, buf)).catch(() => {});
  return ok(buf);
}
