import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Bengali } from "next/font/google";
import { I18nProvider } from "@/i18n/client";
import { getI18n } from "@/i18n/server";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-bengali", display: "swap" });

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getI18n();
  return {
    metadataBase: new URL("https://rupantorsoft.com"),
    title: { default: t.meta.title, template: "%s · BazarOS" },
    description: t.meta.description,
    applicationName: "BazarOS",
    alternates: { canonical: "/saas/bazaros" },
    openGraph: { siteName: "BazarOS by Rupantorsoft", type: "website", url: "/saas/bazaros" },
  };
}

export const viewport: Viewport = { themeColor: "#0f9d7a", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const { lang, t } = await getI18n();
  return (
    <html lang={lang} className={`${inter.variable} ${bengali.variable}`}>
      <body className="min-h-dvh font-sans">
        <I18nProvider lang={lang} t={t}>
          {children}
        </I18nProvider>
      </body>
    </html>
  );
}
