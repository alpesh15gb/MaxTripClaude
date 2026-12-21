/**
 * Where to send someone after signing in or out. Only a path on this site is allowed: "//host" and
 * "/\host" look like paths but browsers open them as another site, and tabs or line breaks are
 * dropped by browsers, which would turn "/<tab>/host" into the same thing.
 */
export function safeNext(v: unknown): string | null {
  if (typeof v !== "string" || !v.startsWith("/") || /[\u0000-\u0020\u007f\\]/.test(v) || v.startsWith("//")) return null;
  const base = "http://same-site.invalid";
  try {
    if (new URL(v, base).origin !== base) return null;
  } catch {
    return null;
  }
  return v;
}
