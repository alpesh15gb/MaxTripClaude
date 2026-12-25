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

// Crawlers that get the page with its title, description and canonical in <head>, as one piece. Next.js
// otherwise streams those tags later in the page for anyone it thinks runs JavaScript, Googlebot included.
// This is Next's own list plus Google's and Bing's main crawlers and the AI search crawlers, which read
// the HTML as sent.
const htmlLimitedBots =
  /Googlebot|[\w-]+-Google|Google-[\w-]+|Chrome-Lighthouse|bingbot|BingPreview|Slurp|DuckDuckBot|baiduspider|yandex|sogou|applebot|facebookexternalhit|facebookcatalog|Twitterbot|LinkedInBot|Slackbot|Discordbot|WhatsApp|TelegramBot|SkypeUriPreview|redditbot|OAI-SearchBot|ChatGPT-User|GPTBot|PerplexityBot|Claude-SearchBot|Claude-User|ClaudeBot|ia_archiver|googleweblight/i;

const nextConfig: NextConfig = {
  htmlLimitedBots,
  reactStrictMode: true,
  poweredByHeader: false,
  distDir: process.env.NEXT_DIST_DIR || ".next",
  serverExternalPackages: ["@prisma/client", "bcryptjs"],
  experimental: { optimizePackageImports: ["lucide-react"] },
  // Pictures are plain <img> tags, so the image optimiser has no business fetching other sites.
  images: { remotePatterns: [] },
  headers: async () => [
    { source: "/:path*", headers: securityHeaders },
  ],
};
export default nextConfig;
