import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import OfflineProvider from "@/components/OfflineProvider";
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
  "Ad-free, full-resolution photo chapters and simple planning tools for trips, celebrations, and special moments.";
const title = "hiplah | Plan the moments. Keep the memories.";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL || "https://hiplah.vercel.app",
  ),
  title: {
    default: title,
    template: "%s | hiplah",
  },
  description,
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "hiplah",
  },
  openGraph: {
    title,
    description,
    type: "website",
    siteName: "hiplah",
  },
  twitter: {
    card: "summary_large_image",
    title,
    description,
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#121212",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${inter.variable} ${playfair.variable}`}>
      <body>
        <OfflineProvider />
        {children}
      </body>
    </html>
  );
}
