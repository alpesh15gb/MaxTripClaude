// Reporting periods shared by the reports page and its CSV export.
export const PERIODS = [
  { key: "mtd", label: "This month" },
  { key: "last", label: "Last month" },
  { key: "3m", label: "Last 3 months" },
  { key: "6m", label: "Last 6 months" },
  { key: "fy", label: "This financial year" },
  { key: "12m", label: "Last 12 months" },
] as const;
export type PeriodKey = (typeof PERIODS)[number]["key"];

export function resolvePeriod(raw?: string | null, now = new Date()) {
  const key = (PERIODS.find((p) => p.key === raw)?.key ?? "6m") as PeriodKey;
  const y = now.getFullYear();
  const m = now.getMonth();
  let from: Date;
  let to = new Date(y, m + 1, 1);
  if (key === "mtd") from = new Date(y, m, 1);
  else if (key === "last") {
    from = new Date(y, m - 1, 1);
    to = new Date(y, m, 1);
  } else if (key === "3m") from = new Date(y, m - 2, 1);
  else if (key === "6m") from = new Date(y, m - 5, 1);
  else if (key === "12m") from = new Date(y, m - 11, 1);
  else from = new Date(m >= 3 ? y : y - 1, 3, 1);
  const months = (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth();
  return { key, label: PERIODS.find((p) => p.key === key)!.label, from, to, months: Math.max(1, months) };
}
