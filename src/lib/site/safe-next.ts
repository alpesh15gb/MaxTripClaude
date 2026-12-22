/**
 * Where to send someone after signing in or out. Only a path on this site is allowed: "//host" and
 * "/\host" look like paths but browsers open them as another site, and tabs or line breaks are
 * dropped by browsers, which would turn "/<tab>/host" into the same thing.
 */
export function safeNext(v: unknown): string | null {
  if (typeof v !== "string" || !v.startsWith("/") || /[\u0000-\u0020\u007f\\]/.test(v) || v.startsWith("//")) return null;
  const base = "http://same-site.invalid";
  try {
    const u = new URL(v, base);
    // "/.//host" is on this site as written, but turns into "//host" once the dots are worked out.
    if (u.origin !== base || u.pathname.startsWith("//")) return null;
    return u.pathname + u.search + u.hash;
  } catch {
    return null;
  }
}
