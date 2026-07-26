import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProviders } from "@/components/providers/AppProviders";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.APP_URL ?? "http://localhost:3000"),
  title: {
    default: "Nova — AI tarot & astrology",
    template: "%s · Nova",
  },
  description:
    "Draw a card, then actually talk about it. Nova is an AI tarot reader that remembers your reading and reads it through your birth chart.",
  applicationName: "Nova",
  openGraph: {
    title: "Nova — AI tarot & astrology",
    description:
      "Draw a card, then actually talk about it. Nova remembers your reading and reads it through your birth chart.",
    type: "website",
  },
  robots: { index: true, follow: true },
  appleWebApp: { capable: true, title: "Nova", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: "#0c0922",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="bg-night-900 text-t-body antialiased">
        <a
          href="#main"
          className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-full focus:bg-gold focus:px-4 focus:py-2 focus:text-sm focus:font-medium focus:text-ink"
        >
          Skip to content
        </a>
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
