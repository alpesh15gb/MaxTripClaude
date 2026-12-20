// Tidies insurer wording for customer pages. Pure, so client and server pages can share it.
/** "Upto ₹3,500" or "up to $50,000" become the bare amount, for lines that already say "up to". */
export const amountOnly = (s: string) => s.replace(/^\s*up\s*to\s*/i, "").trim();
/** Writes the insurer's "Upto" as "up to" ("Up to" only at the start of the text). */
export const tidyCoverText = (s: string) => s.replace(/\bupto\b/gi, (_m, at: number) => (at === 0 || /^\s*$/.test(s.slice(0, at)) ? "Up to" : "up to"));
/** For a flight: "Cruise cover and $250,000 in-patient care" becomes "$250,000 in-patient care"; a cruise-only line goes. */
export const withoutCruise = (lines: string[]) =>
  lines.map((s) => tidyCoverText(s).replace(/^cruise cover(?: and|,)\s+/i, "")).filter((s) => !/cruise/i.test(s)).map((s) => s.replace(/^\w/, (c) => c.toUpperCase()));
