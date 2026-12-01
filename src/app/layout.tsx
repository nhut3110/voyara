import { ViewTransition } from "react";
import type { Metadata, Viewport } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { OfflineBanner } from "@/components/shared/offline-banner";
import { LiquidGlassDefs } from "@/components/shared/liquid-glass-defs";
import { AppProviders } from "@/components/providers/app-providers";
import { getMessagesForLocale, resolveServerLocale } from "@/i18n/request";
import { resolveMetadataBase } from "@/lib/metadata";
import "./globals.css";

const geistSans = Geist({
  subsets: ["latin", "vietnamese"],
  display: "swap",
  variable: "--font-geist",
});

const geistMono = Geist_Mono({
  subsets: ["latin", "vietnamese"],
  display: "swap",
  variable: "--font-geist-mono",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#F2F5F8" },
    { media: "(prefers-color-scheme: dark)", color: "#080C12" },
  ],
};

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  applicationName: "Voyara",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: "Voyara",
  },
  title: {
    default: "Voyara — Quản lý chi tiêu du lịch",
    template: "%s | Voyara",
  },
  description:
    "Ghi lại chi tiêu trước, trong và sau chuyến đi; theo dõi ngân sách và chia sẻ cùng bạn đồng hành.",
  icons: {
    icon: [
      { url: "/brand/voyara-icon-32.png", sizes: "32x32", type: "image/png" },
      { url: "/brand/voyara-icon-192.png", sizes: "192x192", type: "image/png" },
    ],
    apple: [
      {
        url: "/brand/voyara-apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
    ],
  },
  openGraph: {
    type: "website",
    locale: "vi_VN",
    url: "/",
    siteName: "Voyara",
    title: "Voyara — Quản lý chi tiêu du lịch",
    description:
      "Ghi lại chi tiêu trước, trong và sau chuyến đi; theo dõi ngân sách và chia sẻ cùng bạn đồng hành.",
    images: [
      {
        url: "/og/voyara-og.png",
        width: 1376,
        height: 768,
        type: "image/png",
        alt: "Voyara — Quản lý chi tiêu du lịch",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "Voyara — Quản lý chi tiêu du lịch",
    description:
      "Ghi lại chi tiêu trước, trong và sau chuyến đi; theo dõi ngân sách và chia sẻ cùng bạn đồng hành.",
    images: ["/og/voyara-og.png"],
  },
};

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const locale = await resolveServerLocale();
  const messages = getMessagesForLocale(locale);
  const nonce = (await headers()).get("x-nonce") ?? undefined;

  return (
    <html
      lang={locale}
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable}`}
    >
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <AppProviders locale={locale} messages={messages} nonce={nonce}>
          <LiquidGlassDefs />
          <div className="spatial-aura" aria-hidden="true" />
          <a
            href="#main-content"
            className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-full focus:bg-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-primary-foreground focus:shadow-lg"
          >
            {messages.common.skipLink}
          </a>
          <OfflineBanner />
          <ViewTransition name="page">{children}</ViewTransition>
          <Toaster />
        </AppProviders>
      </body>
    </html>
  );
}
