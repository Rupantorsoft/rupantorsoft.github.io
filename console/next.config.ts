import path from "node:path";
import type { NextConfig } from "next";

/**
 * Served under https://rupantorsoft.com/auth (later also /app and /admin) through rewrites in the root
 * vercel.json. There is no basePath, because the three areas sit at the root of the site.
 */
// Behind the rewrite the browser's Origin (rupantorsoft.com) differs from this deployment's host, and
// Next.js would reject Server Actions as CSRF. Trust exactly the public host.
const publicHost = new URL(process.env.SITE_URL ?? "https://rupantorsoft.com").host;

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  trailingSlash: false,
  // The repo root has its own package-lock.json (the static website); this app is self-contained.
  turbopack: { root: path.join(import.meta.dirname) },
  agentRules: false,
  experimental: { agentUpgrade: false, serverActions: { allowedOrigins: [publicHost] } },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
        ],
      },
    ];
  },
};

export default nextConfig;
