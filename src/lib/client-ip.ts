// The network address of a request, for limits. Our proxy sets X-Real-IP itself, so that one is used
// first. The first X-Forwarded-For entry is whatever the client wrote, so only the last one (added by
// the nearest proxy) is ever used. An IPv6 customer owns a whole /64, so that is what gets counted.

/** One key per client: IPv4 as it is, IPv6 cut to its /64. Null when it isn't an address. */
export function addressKey(raw: string | null | undefined): string | null {
  const ip = (raw ?? "").trim().toLowerCase().replace(/^\[|\]$/g, "").split("%")[0];
  const v4 = ip.match(/^(?:::ffff:)?(\d{1,3}(?:\.\d{1,3}){3})$/);
  if (v4) return v4[1];
  if (!/^[0-9a-f:]+$/.test(ip) || !ip.includes(":")) return null;
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  if (groups.length !== 8 || groups.some((x) => x.length > 4)) return null;
  return `${groups.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "") || "0").join(":")}::/64`;
}

export function addressOf(h: { get(name: string): string | null }): string | null {
  return addressKey(h.get("x-real-ip")) ?? addressKey(h.get("x-forwarded-for")?.split(",").at(-1));
}
