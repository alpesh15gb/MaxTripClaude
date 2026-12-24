import { adminBase } from "@/lib/admin/path";
import { safeNext } from "@/lib/site/safe-next";

/** Where to go after an admin sign-in: the admin page that was asked for, or else the dashboard. */
export function adminNext(raw: string) {
  const base = adminBase();
  const next = safeNext(raw);
  const path = next?.split(/[?#]/)[0] ?? "";
  return next && (path === base || path.startsWith(`${base}/`)) && path !== `${base}/login` ? next : base;
}
