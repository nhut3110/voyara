import type { Metadata, Viewport } from "next";
import { Be_Vietnam_Pro } from "next/font/google";
import { Toaster } from "@/components/ui/sonner";
import { OfflineBanner } from "@/components/shared/offline-banner";
import { resolveMetadataBase } from "@/lib/metadata";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin", "vietnamese"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
  variable: "--font-be-vietnam-pro",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F7F5EF",
};

export const metadata: Metadata = {
  metadataBase: resolveMetadataBase(),
  applicationName: "Voyara",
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

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi" className={beVietnamPro.variable}>
      <body className="min-h-dvh bg-background font-sans text-foreground antialiased">
        <a
          href="#main-content"
          className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-primary focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-primary-foreground"
        >
          Chuyển tới nội dung chính
        </a>
        <OfflineBanner />
        {children}
        <Toaster />
      </body>
    </html>
  );
}
