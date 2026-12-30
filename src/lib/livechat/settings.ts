// The chat's own settings, entered in admin Settings > Chat. Pure, so tests can call it.
export const CHAT_KEYS = { on: "chat.on", from: "chat.from", to: "chat.to", wait: "chat.waitMinutes", aiPerDay: "chat.aiPerDay" } as const;

export interface ChatSettings {
  on: boolean;
  /** "HH:MM", India time. Staff phones are only notified between these. */
  from: string;
  to: string;
  /** Minutes without an answer before the customer is asked for a number or email. */
  wait: number;
  /** AI answers a day, for the whole site. After that the prepared answers take over until midnight. */
  aiPerDay: number;
}

const time = (v: string | undefined, d: string) => (/^([01]\d|2[0-3]):[0-5]\d$/.test(v ?? "") ? v! : d);
const int = (v: string | undefined, d: number, min: number, max: number) => {
  const n = /^\d{1,5}$/.test(v ?? "") ? Number(v) : NaN;
  return n >= min && n <= max ? n : d;
};

export const WAIT_RANGE = [1, 60] as const;
export const AI_RANGE = [0, 5000] as const;

export function chatSettings(s: Record<string, string | undefined>): ChatSettings {
  return {
    on: s[CHAT_KEYS.on] === "yes",
    from: time(s[CHAT_KEYS.from], "09:00"),
    to: time(s[CHAT_KEYS.to], "21:00"),
    wait: int(s[CHAT_KEYS.wait], 3, ...WAIT_RANGE),
    aiPerDay: int(s[CHAT_KEYS.aiPerDay], 300, ...AI_RANGE),
  };
}

/** The clock in India, whatever the server's own time zone. */
export function indiaClock(now = new Date()) {
  const t = new Date(now.getTime() + 330 * 60_000).toISOString();
  return { day: t.slice(0, 10), time: t.slice(11, 16) };
}

/** Whether staff are there now. The same time twice means all day; a later start than end runs past midnight. */
export function staffHours(c: Pick<ChatSettings, "from" | "to">, now = new Date()) {
  const t = indiaClock(now).time;
  if (c.from === c.to) return true;
  return c.from < c.to ? t >= c.from && t < c.to : t >= c.from || t < c.to;
}

export function clockText(t: string) {
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 || 12}${m ? `:${String(m).padStart(2, "0")}` : ""} ${h < 12 ? "AM" : "PM"}`;
}
