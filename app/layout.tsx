import type { Metadata, Viewport } from "next";
import { Manrope, Montserrat } from "next/font/google";
import { SITE_NAME, VENUE_AREA } from "@/lib/config";
import "./globals.css";

// Montserrat matches the Smash Orbit logo lettering.
const display = Montserrat({
  subsets: ["latin"],
  weight: ["600", "700", "800"],
  style: ["normal", "italic"],
  variable: "--font-display",
  display: "swap",
});

const body = Manrope({
  subsets: ["latin"],
  variable: "--font-body",
  display: "swap",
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
