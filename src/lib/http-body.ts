// Reads a request body up to a limit, so nobody can fill the server's memory with a huge one.
export class BodyTooLarge extends Error {
  constructor() {
    super("Request body is too large");
  }
}

export async function readBody(req: Request, maxBytes: number): Promise<Uint8Array<ArrayBuffer>> {
  if (Number(req.headers.get("content-length") ?? 0) > maxBytes) throw new BodyTooLarge();
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  while (reader) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLarge();
    }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.byteLength;
  }
  return out;
}

export const readText = async (req: Request, maxBytes: number) => new TextDecoder().decode(await readBody(req, maxBytes));

export async function readForm(req: Request, maxBytes: number): Promise<FormData> {
  const body = await readBody(req, maxBytes);
  return new Response(body, { headers: { "content-type": req.headers.get("content-type") ?? "" } }).formData();
}
