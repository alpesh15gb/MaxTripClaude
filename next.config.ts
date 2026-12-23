import type { NextConfig } from "next";

// Sent with every page. The content policy covers framing, plug-ins and <base>; scripts are not
// restricted yet, because Razorpay's checkout loads its own and has to be tested against live keys first.
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'; base-uri 'self'; object-src 'none'" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
  experimental: { optimizePackageImports: ["lucide-react"] },
  // Pictures are plain <img> tags, so the image optimiser has no business fetching other sites.
  images: { remotePatterns: [] },
  headers: async () => [
    { source: "/:path*", headers: securityHeaders },
    // Kept out of search engines here rather than in robots.txt, which would tell everyone the address.
    { source: "/admin/:path*", headers: [{ key: "X-Robots-Tag", value: "noindex, nofollow" }] },
  ],
};
export default nextConfig;
