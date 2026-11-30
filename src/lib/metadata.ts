import type { Metadata } from "next";

export function resolveMetadataBase(): URL {
  const raw = process.env.APP_ORIGIN?.trim() || "http://localhost:3000";
  try {
    return new URL(raw);
  } catch {
    return new URL("http://localhost:3000");
  }
}

export const PRIVATE_ROUTE_METADATA: Metadata = {
  title: "Voyara",
  description:
    "Ghi lại chi tiêu trước, trong và sau chuyến đi; theo dõi ngân sách và chia sẻ cùng bạn đồng hành.",
  robots: {
    index: false,
    follow: false,
    nocache: true,
    googleBot: {
      index: false,
      follow: false,
      noimageindex: true,
    },
  },
  openGraph: {
    type: "website",
    locale: "vi_VN",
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
