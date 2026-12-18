import type { FareRuleItem, FareRules } from "../types";

// TripJack's fare rule answer (/fms/v1/farerule), read defensively because the exact shape isn't
// confirmed: { fareRule: { "HYD-DEL": { fr|tfr: { CANCELLATION|DATECHANGE|NO_SHOW: { DEFAULT|<slab>: {
// amount, additionalFee, policyInfo, st, et } } } } } }. st/et are hours before departure.

const KIND: Record<string, FareRuleItem["kind"]> = { CANCELLATION: "CANCELLATION", DATECHANGE: "DATE_CHANGE", DATE_CHANGE: "DATE_CHANGE", NO_SHOW: "NO_SHOW", NOSHOW: "NO_SHOW" };

const num = (v: unknown) => {
  const n = typeof v === "string" ? Number(v.replace(/[^\d.]/g, "")) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : undefined;
};

export function cleanPolicy(t: unknown): string | undefined {
  if (typeof t !== "string") return undefined;
  const s = t
    .replace(/__nls__/g, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s+/g, "\n")
    .trim();
  return s ? s.slice(0, 600) : undefined;
}

function windowLabel(st: unknown, et: unknown): string | undefined {
  const a = num(st);
  const b = num(et);
  if (a === undefined && b === undefined) return undefined;
  const lo = Math.min(a ?? 0, b ?? 0);
  const hi = Math.max(a ?? 0, b ?? 0);
  const h = (n: number) => (n % 24 === 0 && n >= 48 ? `${n / 24} days` : `${n} hours`);
  if (hi >= 8000 || hi === 0) return lo > 0 ? `More than ${h(lo)} before departure` : undefined;
  if (lo === 0) return `Within ${h(hi)} of departure`;
  return `Between ${h(lo)} and ${h(hi)} before departure`;
}

function itemsOf(rules: unknown): FareRuleItem[] {
  if (!rules || typeof rules !== "object") return [];
  const out: FareRuleItem[] = [];
  for (const [k, slabs] of Object.entries(rules as Record<string, unknown>)) {
    const kind = KIND[k.toUpperCase()];
    if (!kind || !slabs || typeof slabs !== "object") continue;
    const list = Array.isArray(slabs) ? slabs : Object.values(slabs as Record<string, unknown>);
    for (const r of list) {
      if (!r || typeof r !== "object") continue;
      const o = r as Record<string, unknown>;
      const item: FareRuleItem = { kind, window: windowLabel(o.st, o.et), amount: num(o.amount), fee: num(o.additionalFee), text: cleanPolicy(o.policyInfo) };
      if (item.amount !== undefined || item.text) out.push(item);
    }
  }
  const order = { CANCELLATION: 0, DATE_CHANGE: 1, NO_SHOW: 2 };
  return out.sort((x, y) => order[x.kind] - order[y.kind]);
}

export function parseFareRules(res: unknown): FareRules {
  const root = (res as { fareRule?: unknown })?.fareRule;
  const routes: FareRules["routes"] = [];
  if (root && typeof root === "object") {
    for (const [route, v] of Object.entries(root as Record<string, unknown>)) {
      const o = (v ?? {}) as Record<string, unknown>;
      // Mini rules (fr) are structured; the full rules (tfr) are a fallback.
      let items = itemsOf(o.fr);
      if (!items.length) items = itemsOf(o.tfr);
      if (!items.length) items = itemsOf(o);
      if (items.length) routes.push({ route: route.replace(/_/g, "-"), items });
    }
  }
  return { routes, note: routes.length ? undefined : "The airline didn't send its rules. Fees follow the airline's fare conditions." };
}
