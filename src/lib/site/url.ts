/** The public address of the site, without a trailing slash (APP_URL in production). */
export const siteUrl = () => (process.env.APP_URL || "https://maxtravel.in").replace(/\/$/, "");

/**
 * Where payment gateways send the shopper back to. In production this only ever comes from settings
 * (APP_URL, or the address Vercel gives a preview), never from what the request claims its host is.
 */
export function publicOrigin(requestOrigin: () => string): string {
  if (process.env.NODE_ENV !== "production") return requestOrigin();
  if (!process.env.APP_URL && process.env.VERCEL_URL) return `https://${process.env.VERCEL_URL}`;
  return siteUrl();
}
