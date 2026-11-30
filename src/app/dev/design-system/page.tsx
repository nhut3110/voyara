import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { guardDesignSystemGalleryRoute } from "@/app/dev/design-system/guard";
import { DesignSystemGalleryClient } from "@/app/dev/design-system/gallery-client";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Design System Gallery (Dev Only)",
};

export default function DesignSystemGalleryPage() {
  guardDesignSystemGalleryRoute(process.env.NODE_ENV, notFound);

  return <DesignSystemGalleryClient />;
}
