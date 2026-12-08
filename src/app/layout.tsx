import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import "./globals.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

const playfair = Playfair_Display({
  variable: "--font-playfair",
  subsets: ["latin"],
});

const description =
  "Ad-free, widescreen photo chapters. Curate your trips in high definition and share them with a single link.";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "https://hiplah.vercel.app",
  ),
  title: "hiplah | Your highlights, in widescreen",
  description,
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "hiplah",
  },
  openGraph: {
    title: "hiplah | Your highlights, in widescreen",
    description,
    type: "website",
    siteName: "hiplah",
  },
  twitter: {
    card: "summary_large_image",
    title: "hiplah | Your highlights, in widescreen",
    description,
  },
};

export const viewport: Viewport = {
  themeColor: "#121212",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable}`}>
      <body>{children}</body>
    </html>
  );
}
