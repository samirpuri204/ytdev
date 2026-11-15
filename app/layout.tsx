import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Instrument_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import { Shell } from "@/components/shell";
import { Nav } from "@/components/nav";
import { SITE_URL } from "@/lib/site";

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-bricolage",
  weight: ["400", "600", "700", "800"],
});

const instrument = Instrument_Sans({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-instrument",
  weight: ["400", "500", "600"],
});

const jetbrains = JetBrains_Mono({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-jetbrains",
  weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "YTDEV — rip any video, straight to disk",
    template: "%s — YTDEV",
  },
  description:
    "YTDEV is a browser front end for yt-dlp: the same engine that powers a million scripts, wrapped in a fast interface. Paste a link, pick a format, keep the file. thousands of sites, no ads, no watermark.",
  keywords: [
    "yt-dlp",
    "video downloader",
    "instagram downloader",
    "tiktok downloader",
    "youtube downloader",
    "audio extractor",
    "open source",
  ],
  authors: [{ name: "Samir Puri", url: "https://samirpuri.com.np" }],
  creator: "Samir Puri",
  openGraph: {
    type: "website",
    title: "YTDEV — rip any video, straight to disk",
    description:
      "The yt-dlp engine, weaponised for the browser. Thousands of sites. No ads. No watermark. No account.",
    siteName: "YTDEV",
  },
  twitter: {
    card: "summary_large_image",
    title: "YTDEV — rip any video, straight to disk",
    description: "The yt-dlp engine, weaponised for the browser.",
  },
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#07070a",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${bricolage.variable} ${instrument.variable} ${jetbrains.variable}`}
      suppressHydrationWarning
    >
      <body className="noise min-h-screen bg-void text-ink antialiased">
        <Shell>
          <Nav />
          <main id="main">{children}</main>
        </Shell>
      </body>
    </html>
  );
}
