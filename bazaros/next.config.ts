import path from "node:path";
import type { NextConfig } from "next";
import { BASE_PATH } from "./src/lib/base-path";

/**
 * BazarOS is served ONLY under https://rupantorsoft.com/saas/bazaros.
 * Next.js prefixes basePath on <Link>, router navigation and /_next assets, but NOT on
 * raw fetch() URLs, cookie paths, service-worker scope or <img>/next/image src values.
 * Use withBasePath() from src/lib/config.ts for those. BASE_PATH lives in src/lib/base-path.ts.
 */
// Behind the rupantorsoft.com rewrite the browser's Origin (rupantorsoft.com) can differ from the host
// this deployment sees, and Next.js rejects such Server Actions as CSRF. Trust exactly the public host.
const publicHost = new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://rupantorsoft.com/saas/bazaros").host;

const nextConfig: NextConfig = {
  basePath: BASE_PATH,
  reactStrictMode: true,
  poweredByHeader: false,
  // The app is reached through the rupantorsoft.com rewrite (Phase 5); no trailing-slash duplicates.
  trailingSlash: false,
  // The repo root has its own package-lock.json (the static website); this app is self-contained.
  turbopack: { root: path.join(import.meta.dirname) },
  // Project rules live in CLAUDE.md; don't let `next dev` write an AGENTS.md here.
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
        ],
      },
      {
        // The service worker must always be re-checked, or a fix could take days to reach counters.
        source: "/sw.js",
        headers: [
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
        ],
      },
    ];
  },
};

export default nextConfig;
