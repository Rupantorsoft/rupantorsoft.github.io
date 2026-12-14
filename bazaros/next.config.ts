import path from "node:path";
import type { NextConfig } from "next";
import { BASE_PATH } from "./src/lib/base-path";

/**
 * BazarOS is served ONLY under https://rupantorsoft.com/saas/bazaros.
 * Next.js prefixes basePath on <Link>, router navigation and /_next assets, but NOT on
 * raw fetch() URLs, cookie paths, service-worker scope or <img>/next/image src values.
 * Use withBasePath() from src/lib/config.ts for those. BASE_PATH lives in src/lib/base-path.ts.
 */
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
  experimental: { agentUpgrade: false },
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
    ];
  },
};

export default nextConfig;
