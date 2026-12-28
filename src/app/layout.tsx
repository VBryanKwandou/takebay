import type { Metadata } from "next";
import { JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import "./globals.css";
import { LocaleProvider } from "@/lib/i18n/LocaleProvider";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-plus-jakarta",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL("https://takebay.vercel.app"),
  title: "Takebay — Real-Time Multi-Agent MCP Video Editor",
  description:
    "Connect Antigravity, Claude Code, Cursor, or Codex directly to a CapCut-style live timeline. Run rough cuts, pull up to 30 vertical shorts, inspect frames, and export to Premiere, Resolve, Avid, or CapCut.",
  icons: { icon: "/logo.svg" },
  openGraph: {
    title: "Takebay — Real-Time Multi-Agent MCP Video Editor",
    description:
      "Streamable HTTP MCP server paired with a real-time CapCut-style studio, AI Clipper, and Solana Devnet edit seals.",
    images: ["/og.png"],
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "Takebay — Real-Time Multi-Agent MCP Video Editor",
    images: ["/og.png"],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-[var(--bg-void)] text-[var(--ink-primary)] antialiased">
        <LocaleProvider>{children}</LocaleProvider>
      </body>
    </html>
  );
}
