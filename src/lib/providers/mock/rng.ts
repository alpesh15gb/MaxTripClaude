// Small deterministic PRNG so sandbox results are stable for the same search (fast, cache friendly, testable).
export function hashStr(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rng(seed: string | number) {
  let a = typeof seed === "number" ? seed : hashStr(seed);
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const pick = <T,>(r: () => number, arr: T[]) => arr[Math.floor(r() * arr.length)];
export const between = (r: () => number, min: number, max: number) => Math.floor(min + r() * (max - min + 1));

export function encodeRef(obj: unknown) {
  return Buffer.from(JSON.stringify(obj)).toString("base64url");
}
export function decodeRef<T>(s: string): T {
  return JSON.parse(Buffer.from(s, "base64url").toString("utf8")) as T;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
