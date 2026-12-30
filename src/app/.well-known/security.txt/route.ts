import { BRAND } from "@/lib/brand";
import { SITE_URL } from "@/lib/site/seo";

export const dynamic = "force-dynamic";

/** Where to report a security problem (RFC 9116). */
export function GET() {
  const expires = new Date(Date.now() + 180 * 86400_000).toISOString();
  return new Response(`Contact: mailto:${BRAND.email}\nExpires: ${expires}\nPreferred-Languages: en\nCanonical: ${SITE_URL}/.well-known/security.txt\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
