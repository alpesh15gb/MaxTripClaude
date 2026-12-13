// Browser side of /api/search/prefetch: fire-and-forget, each distinct search sent at most once per page.
const sent = new Set<string>();

export function prefetchSearch(kind: "flight" | "hotel" | "hotel-detail", q: string, id?: string) {
  if (typeof window === "undefined") return;
  const key = `${kind}|${id ?? ""}|${q}`;
  if (sent.has(key)) return;
  sent.add(key);
  // Respect data-saver: skip speculative searches.
  const conn = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
  if (conn?.saveData) return;
  fetch("/api/search/prefetch", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ kind, q, id }),
    keepalive: true,
  }).catch(() => sent.delete(key));
}
