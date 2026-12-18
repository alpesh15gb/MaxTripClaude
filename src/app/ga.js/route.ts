// Google Analytics loader, configured at run time from GA_MEASUREMENT_ID (e.g. G-ABC123XYZ9), so the
// ID can be set on the server without a rebuild. With no ID it returns an empty script.
export const dynamic = "force-dynamic";

export function GET() {
  const id = (process.env.GA_MEASUREMENT_ID ?? "").trim();
  const body = /^G-[A-Z0-9]{4,15}$/.test(id)
    ? `(function(){var s=document.createElement("script");s.async=true;s.src="https://www.googletagmanager.com/gtag/js?id=${id}";document.head.appendChild(s);window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}window.gtag=gtag;gtag("js",new Date());gtag("config","${id}",{anonymize_ip:true});})();`
    : "/* analytics off */";
  return new Response(body, { headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "public, max-age=300" } });
}
