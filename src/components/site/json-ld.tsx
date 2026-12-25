import { jsonLd } from "@/lib/site/seo";

/** Structured data for search engines (schema.org JSON-LD), rendered in the page's HTML. */
export function JsonLd({ data }: { data: object | object[] }) {
  const nodes = Array.isArray(data) ? data : [data];
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd(...nodes) }} />;
}
