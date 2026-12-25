// Live chat (Chatwoot, on our own server). Set with CHATWOOT_URL and CHATWOOT_WEBSITE_TOKEN; without both, there is no chat.

export interface ChatConfig {
  url: string;
  token: string;
}

/** The chat server and inbox, or null when chat is off or its settings can't be right. */
export function chatConfig(env: Record<string, string | undefined> = process.env): ChatConfig | null {
  const token = (env.CHATWOOT_WEBSITE_TOKEN ?? "").trim();
  if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) return null;
  try {
    const u = new URL((env.CHATWOOT_URL ?? "").trim());
    // The chat's script runs inside our pages, so it only ever comes over HTTPS (or from this computer in development).
    const local = env.NODE_ENV !== "production" && u.protocol === "http:" && u.hostname === "localhost";
    return u.protocol === "https:" || local ? { url: u.origin, token } : null;
  } catch {
    return null;
  }
}

// Chat's script can read the page it is on and tells the desk which page the visitor is viewing. So it is only
// allowed on the pages named here: never on checkout, payment, booking, sign-in, account, corporate or admin pages.
const CHAT_PAGES = /^\/(?:(?:flights|hotels)(?:\/[^/]+)?|hotels\/in\/[^/]+|cabs|insurance|tours|visa|about|contact|fees|refund-policy|shipping-policy|terms|privacy)?$/;

export const chatAllowedOn = (pathname: string): boolean => CHAT_PAGES.test(pathname);
