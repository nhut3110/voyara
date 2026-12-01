import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { listSpacesForUser } from "@/server/spaces/service";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import {
  LocaleSwitcher,
  ThemeToggle,
} from "@/components/shared/theme-locale-controls";
import { CreateSpaceWizardClient } from "@/app/spaces/new/wizard-client";
import { resolveServerLocale } from "@/i18n/request";

export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Tạo chuyến đi mới",
};

export default async function CreateSpacePage() {
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect("/sign-in?next=/spaces/new");
  }

  const [{ ownedCount, ownedLimit }, locale] = await Promise.all([
    listSpacesForUser({
      accessToken: session.accessToken,
      userId: session.userId,
    }),
    resolveServerLocale(),
  ]);
  const isEn = locale === "en";

  return (
    <div className="min-h-dvh">
      <header className="pt-safe liquid-bar sticky top-0 z-20">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <VoyaraLogo href="/spaces" size="sm" />
          <div className="flex items-center gap-1">
            <LocaleSwitcher compact />
            <ThemeToggle />
            <Link
              href="/spaces"
              className="liquid-card ml-1 inline-flex min-h-10 items-center gap-1 rounded-full px-3 text-xs sm:text-sm font-medium text-muted-foreground hover:text-foreground"
            >
              <ChevronLeft className="size-4" aria-hidden="true" />
              <span>{isEn ? "Back" : "Quay lại"}</span>
            </Link>
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex max-w-[600px] flex-col gap-5 px-4 py-6 sm:px-6 sm:py-8"
      >
        <h1 className="text-2xl leading-8 font-bold tracking-tight text-foreground">
          {isEn ? "New trip" : "Chuyến đi mới"}
        </h1>

        <CreateSpaceWizardClient
          ownedCount={ownedCount}
          ownedLimit={ownedLimit}
        />
      </main>
    </div>
  );
}
