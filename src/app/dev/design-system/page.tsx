import { TripsPageSkeleton, NewTripPageSkeleton } from "@/components/shared/trip-page-skeletons";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { guardDesignSystemGalleryRoute } from "@/app/dev/design-system/guard";
import { DesignSystemGalleryClient } from "@/app/dev/design-system/gallery-client";
import { CreateSpaceWizardClient } from "@/app/spaces/new/wizard-client";
import { ExpenseForm } from "@/features/expenses/components/expense-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Design System Gallery (Dev Only)",
};

export default async function DesignSystemGalleryPage({
  searchParams,
}: {
  searchParams: Promise<{ preview?: string }>;
}) {
  guardDesignSystemGalleryRoute(process.env.NODE_ENV, notFound);
  const { preview } = await searchParams;
  if (preview === "trips-loading") return <TripsPageSkeleton />;
  if (preview === "trip-loading") return <NewTripPageSkeleton />;
  if (preview === "space")
    return (
      <main id="main-content" className="mx-auto max-w-4xl px-4 py-8 sm:px-8">
        <CreateSpaceWizardClient ownedCount={0} ownedLimit={10} />
      </main>
    );
  if (preview === "expense") {
    const actor = "00000000-0000-4000-8000-000000000001";
    return (
      <main id="main-content" className="mx-auto max-w-[640px] px-4 py-8">
        <ExpenseForm
          actorUserId={actor}
          todayInSpaceTimezone="2026-11-30"
          space={{
            id: actor,
            name: "Development preview",
            start_date: "2026-11-30",
            end_date: "2026-12-04",
            timezone: "Asia/Shanghai",
            home_currency_code: "VND",
            home_currency_scale: 0,
            default_currency_code: "VND",
            trip_currencies: ["VND", "CNY"],
            members: [{ user_id: actor, display_name: "Bạn" }],
          }}
        />
      </main>
    );
  }

  return <DesignSystemGalleryClient />;
}
