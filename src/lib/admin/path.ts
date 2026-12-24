// Where the admin panel answers. ADMIN_PATH (for example "/my-desk") moves it to an address of your own, and
// /admin then says "page not found" like any page that doesn't exist. The pages themselves stay in
// src/app/admin: src/middleware.ts passes the private address on to them.
//
// Server code only. In the browser ADMIN_PATH doesn't exist, so client components use useAdminHref()
// from components/admin/admin-path.tsx instead.

const DEFAULT = "/admin";

/** Addresses the site already uses. tests/admin-path.test.ts fails when a new page is missing here. */
export const TAKEN = [
  "about", "account", "airline-logo", "api", "booking", "brand", "cabs", "chat-config", "checkout", "contact", "corporate",
  "destination-photo", "fees", "flights", "forgot-password", "hotels", "insurance", "login", "pay", "pricing", "privacy",
  "refund-policy", "reset-password", "shipping-policy", "signup", "terms", "tours", "trips", "visa",
];

/** The panel's address, without a slash at the end. A value that can't work is ignored, so nobody is locked out. */
export function adminBase(raw = process.env.ADMIN_PATH): string {
  const name = (raw ?? "").trim().replace(/^\/+|\/+$/g, "");
  return /^[a-z0-9][a-z0-9-]{1,63}$/.test(name) && !TAKEN.includes(name) ? `/${name}` : DEFAULT;
}

/** The public address of an admin page, from its usual one: "/admin/bookings" becomes "/my-desk/bookings". */
export const adminHref = (path: string, base = adminBase()): string => base + path.slice(DEFAULT.length);

const under = (path: string, base: string) => path === base || path.startsWith(`${base}/`);

/**
 * What the middleware does with an address: null for the rest of the site, "hidden" for /admin once the
 * panel has moved, or the page in src/app/admin that answers.
 */
export function adminPageFor(pathname: string, base = adminBase()): string | null {
  let path = pathname;
  try {
    path = decodeURIComponent(pathname); // "/%61dmin" is /admin too
  } catch {
    // not valid encoding: judged as it was sent
  }
  if (under(path, base)) return DEFAULT + (under(pathname, base) ? pathname : path).slice(base.length);
  return under(path, DEFAULT) ? "hidden" : null;
}
