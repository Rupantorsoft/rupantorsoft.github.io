import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Bengali } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const bengali = Noto_Sans_Bengali({ subsets: ["bengali"], variable: "--font-bengali", display: "swap" });

export const metadata: Metadata = {
  metadataBase: new URL("https://rupantorsoft.com"),
  title: { default: "BazarOS by Rupantorsoft", template: "%s · BazarOS" },
  description:
    "POS, stock, invoices, dues (বাকি খাতা), expenses and cash flow for Bangladeshi shops and service businesses.",
  applicationName: "BazarOS",
  alternates: { canonical: "/saas/bazaros" },
};

export const viewport: Viewport = { themeColor: "#0f9d7a", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // The language toggle (en / bn) arrives in Phase 2; it switches <html lang> and the dictionaries.
  return (
    <html lang="en" className={`${inter.variable} ${bengali.variable}`}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
