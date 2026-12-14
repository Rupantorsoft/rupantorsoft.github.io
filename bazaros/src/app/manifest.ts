import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/lib/base-path";

/**
 * Served at /saas/bazaros/manifest.webmanifest. The scope keeps the installed POS inside BazarOS and
 * away from the other Rupantorsoft apps on the same origin. Icons and the service worker: Phase 5.
 */
export default function manifest(): MetadataRoute.Manifest {
  return {
    id: `${BASE_PATH}/`,
    name: "BazarOS by Rupantorsoft",
    short_name: "BazarOS",
    description: "POS, stock, dues and cash flow for Bangladeshi businesses",
    start_url: `${BASE_PATH}/app/pos`,
    scope: `${BASE_PATH}/`,
    display: "standalone",
    background_color: "#060b18",
    theme_color: "#060b18",
    lang: "bn",
    categories: ["business", "finance", "productivity"],
  };
}
