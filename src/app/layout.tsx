import type { Metadata } from "next";
import { Anton, Inter, Space_Mono } from "next/font/google";
import "./globals.css";
import { getLang } from "@/lib/i18n-server";
import { LangProvider } from "@/components/LangProvider";

const anton = Anton({ weight: "400", subsets: ["latin", "latin-ext"], variable: "--font-anton" });
const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter" });
const mono = Space_Mono({ weight: ["400", "700"], subsets: ["latin", "latin-ext"], variable: "--font-mono" });

export const metadata: Metadata = {
  title: { default: "EPS · Tickets", template: "%s · EPS" },
  description: "Fan-first ticketing: named tickets, fair resale, live insights for organisers.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const lang = await getLang();
  return (
    <html lang={lang} className={`${anton.variable} ${inter.variable} ${mono.variable}`}>
      <body><LangProvider lang={lang}>{children}</LangProvider></body>
    </html>
  );
}
