import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/lib/base-path";

/**
 * Served at /saas/bazaros/manifest.webmanifest. The scope keeps the installed POS inside BazarOS and
 * away from the other Rupantorsoft apps on the same origin. The service worker is public/sw.js.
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
    icons: [
      { src: `${BASE_PATH}/icons/icon-192.png`, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: `${BASE_PATH}/icons/icon-512.png`, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: `${BASE_PATH}/icons/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: `${BASE_PATH}/icons/bazaros.svg`, sizes: "any", type: "image/svg+xml", purpose: "any" },
    ],
    shortcuts: [
      { name: "কাউন্টার POS", short_name: "POS", url: `${BASE_PATH}/app/pos`, icons: [{ src: `${BASE_PATH}/icons/icon-192.png`, sizes: "192x192" }] },
      { name: "ক্যাশ মিলানো", short_name: "Closing", url: `${BASE_PATH}/app/closing`, icons: [{ src: `${BASE_PATH}/icons/icon-192.png`, sizes: "192x192" }] },
      { name: "বাকি খাতা", short_name: "Dues", url: `${BASE_PATH}/app/contacts`, icons: [{ src: `${BASE_PATH}/icons/icon-192.png`, sizes: "192x192" }] },
    ],
  };
}
