// Google Analytics loader, configured at run time from GA_MEASUREMENT_ID (e.g. G-ABC123XYZ9), so the
// ID can be set on the server without a rebuild. With no ID it returns an empty script. It stays off on
// pages whose address holds a password link, because the page address is what gets reported.
// Only requested after the visitor accepts analytics cookies (components/site/cookie-consent.tsx).
import { analyticsId } from "@/lib/site/cookie-choice";

export const dynamic = "force-dynamic";

export function GET() {
  const id = analyticsId();
  const body = id
    ? `(function(){if(/^\\/reset-password/.test(location.pathname)||/[?&]token=/.test(location.search))return;var s=document.createElement("script");s.async=true;s.src="https://www.googletagmanager.com/gtag/js?id=${id}";document.head.appendChild(s);window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag("js",new Date());gtag("config","${id}",{anonymize_ip:true});})();`
    : "/* analytics off */";
  return new Response(body, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=300" } });
}
