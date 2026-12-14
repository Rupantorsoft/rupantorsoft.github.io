import type { Metadata, Viewport } from "next";
import { Hind_Siliguri, Space_Grotesk } from "next/font/google";
import { I18nProvider } from "@/i18n/client";
import { getI18n } from "@/i18n/server";
import { withBasePath } from "@/lib/config";
import "./globals.css";

// Same fonts as rupantorsoft.com: Hind Siliguri (Bangla + Latin body) and Space Grotesk (display).
const hind = Hind_Siliguri({ subsets: ["bengali", "latin"], weight: ["400", "500", "600", "700"], variable: "--font-hind", display: "swap" });
const grotesk = Space_Grotesk({ subsets: ["latin"], weight: ["500", "700"], variable: "--font-grotesk", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const { t, lang } = await getI18n();
  return {
    metadataBase: new URL("https://rupantorsoft.com"),
    title: { default: t.meta.title, template: "%s | BazarOS" },
    description: t.meta.description,
    applicationName: "BazarOS",
    alternates: { canonical: "/saas/bazaros" },
    icons: {
      icon: [{ url: withBasePath("/brand/favicon-32.png"), sizes: "32x32", type: "image/png" }],
      apple: withBasePath("/brand/apple-touch-icon.png"),
    },
    openGraph: {
      siteName: "Rupantorsoft",
      type: "website",
      url: "/saas/bazaros",
      title: t.meta.title,
      description: t.meta.description,
      locale: lang === "bn" ? "bn_BD" : "en_US",
      images: ["https://rupantorsoft.com/rupantorsoft_logo.png"],
    },
  };
}

export const viewport: Viewport = { themeColor: "#060b18", width: "device-width", initialScale: 1, colorScheme: "dark" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { lang, t } = await getI18n();
  return (
    <html lang={lang} className={`${hind.variable} ${grotesk.variable}`}>
      <body className="min-h-dvh">
        <I18nProvider lang={lang} t={t}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
