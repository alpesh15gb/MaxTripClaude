// Airlines' own web check-in pages, checked against each airline's site (18 Dec 2026). Airlines not
// listed get a plain "check in on the airline's website or app" line, never a guessed link.
const CHECKIN: Record<string, string> = {
  "6E": "https://www.goindigo.in/web-check-in.html",
  AI: "https://www.airindia.com/in/en/manage/web-checkin.html",
  QP: "https://www.akasaair.com/check-in/web-check-in",
};

export const checkinUrl = (airline: string) => CHECKIN[airline.toUpperCase()] ?? null;

/** Web check-in usually opens 48 hours before departure for domestic flights (24 for some airlines). */
export function checkinOpen(depart: string, now = Date.now()) {
  const t = new Date(`${depart.slice(0, 16)}:00+05:30`).getTime();
  if (!Number.isFinite(t)) return false;
  return t - now <= 48 * 3600_000 && t - now > 60 * 60_000;
}
