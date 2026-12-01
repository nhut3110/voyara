import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Voyara — Travel Ledger & Copilot",
    short_name: "Voyara",
    description:
      "Track multi-currency trip expenses, budgets, and live group collaboration.",
    start_url: "/spaces",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#080C12",
    theme_color: "#0B5D6B",
    categories: ["finance", "travel", "productivity"],
    icons: [
      {
        src: "/brand/voyara-icon-32.png",
        sizes: "32x32",
        type: "image/png",
      },
      {
        src: "/brand/voyara-icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/brand/voyara-apple-touch-icon.png",
        sizes: "180x180",
        type: "image/png",
      },
      {
        src: "/brand/voyara-logo.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
    ],
  };
}
