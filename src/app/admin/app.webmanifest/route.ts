import { adminHref } from "@/lib/admin/path";

export const dynamic = "force-dynamic";

export function GET() {
  return Response.json(
    {
      id: adminHref("/admin"),
      name: "Max Travel Admin",
      short_name: "Max Admin",
      start_url: adminHref("/admin/chats"),
      scope: adminHref("/admin"),
      display: "standalone",
      background_color: "#ffffff",
      theme_color: "#341d85",
      icons: [
        { src: "/brand/app/admin-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
        { src: "/brand/app/admin-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
        // The same picture: the plane sits inside the circle Android cuts out.
        { src: "/brand/app/admin-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      ],
    },
    { headers: { "content-type": "application/manifest+json", "cache-control": "no-store" } },
  );
}
