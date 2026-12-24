// The visitor's answer to the analytics question, kept in their own browser.
export const ANALYTICS_CHOICE_KEY = "mt_analytics_choice";
const ASK_AGAIN_MS = 365 * 86400_000;

type Store = Pick<Storage, "getItem" | "setItem">;

/** "yes", "no", or null when they haven't been asked, or were asked over a year ago. */
export function readChoice(store: Store, now = Date.now()): "yes" | "no" | null {
  try {
    const [v, at] = (store.getItem(ANALYTICS_CHOICE_KEY) ?? "").split("|");
    if ((v !== "yes" && v !== "no") || !(now - Number(at) < ASK_AGAIN_MS)) return null;
    return v;
  } catch {
    return null; // storage is blocked: nothing is loaded without a yes
  }
}

export function writeChoice(store: Store, v: "yes" | "no", now = Date.now()) {
  try {
    store.setItem(ANALYTICS_CHOICE_KEY, `${v}|${now}`);
  } catch {
    /* storage is blocked: the answer holds for this page only */
  }
}

/** The Google Analytics id, or null when it is off or can't be right. */
export function analyticsId(env: Record<string, string | undefined> = process.env) {
  const id = (env.GA_MEASUREMENT_ID ?? "").trim();
  return /^G-[A-Z0-9]{4,15}$/.test(id) ? id : null;
}
