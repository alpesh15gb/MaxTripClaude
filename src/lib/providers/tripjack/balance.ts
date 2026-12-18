import { tj } from "./client";

/**
 * Reads the TripJack wallet balance. TripJack lists a balance endpoint for partners but the path isn't
 * in our copy of the docs, so it is set with TRIPJACK_BALANCE_PATH (from the docs that came with the
 * API key). The answer is read defensively: the first number found under a "balance" style field.
 */
export async function tripjackBalance(): Promise<{ ok: true; balance: number } | { ok: false; reason: string }> {
  const path = process.env.TRIPJACK_BALANCE_PATH?.trim();
  if (!path) return { ok: false, reason: "Set TRIPJACK_BALANCE_PATH to the balance endpoint from TripJack's docs to see the wallet here." };
  try {
    const res = await tj<unknown>(path.startsWith("/") ? path : `/${path}`, {}, 15000);
    const n = findBalance(res);
    return n === undefined ? { ok: false, reason: "TripJack answered, but no balance figure was found in the answer." } : { ok: true, balance: n };
  } catch (e) {
    return { ok: false, reason: (e as Error).message };
  }
}

export function findBalance(v: unknown, depth = 0): number | undefined {
  if (!v || typeof v !== "object" || depth > 4) return undefined;
  for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
    if (/balance/i.test(k)) {
      const n = typeof x === "number" ? x : typeof x === "string" && x.trim() !== "" ? Number(x) : NaN;
      if (Number.isFinite(n)) return n;
    }
  }
  for (const x of Object.values(v as Record<string, unknown>)) {
    const n = findBalance(x, depth + 1);
    if (n !== undefined) return n;
  }
  return undefined;
}
