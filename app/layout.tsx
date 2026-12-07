import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { SITE_NAME, VENUE_AREA } from "@/lib/config";
import "./globals.css";

// Fonts are bundled in app/fonts (SIL Open Font License), so the build never
// needs to download them. Montserrat matches the Smash Orbit logo lettering.
const display = localFont({
  variable: "--font-display",
  display: "swap",
  src: [
    { path: "./fonts/montserrat-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/montserrat-latin-700-normal.woff2", weight: "700", style: "normal" },
    { path: "./fonts/montserrat-latin-800-normal.woff2", weight: "800", style: "normal" },
    { path: "./fonts/montserrat-latin-800-italic.woff2", weight: "800", style: "italic" },
  ],
});

const body = localFont({
  variable: "--font-body",
  display: "swap",
  src: [
    { path: "./fonts/manrope-latin-400-normal.woff2", weight: "400", style: "normal" },
    { path: "./fonts/manrope-latin-500-normal.woff2", weight: "500", style: "normal" },
    { path: "./fonts/manrope-latin-600-normal.woff2", weight: "600", style: "normal" },
    { path: "./fonts/manrope-latin-700-normal.woff2", weight: "700", style: "normal" },
  ],
});

export const metadata: Metadata = {
  title: { default: `${SITE_NAME} | Book your game`, template: `%s | ${SITE_NAME}` },
  description: `Book football, badminton and pickleball slots in ${VENUE_AREA} and pay by UPI.`,
};

export const viewport: Viewport = {
  themeColor: "#020817",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${display.variable} ${body.variable}`}>
      <body className="min-h-dvh font-sans text-chalk antialiased">{children}</body>
    </html>
  );
}
