import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { listSpacesForUser } from "@/server/spaces/service";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { CreateSpaceWizardClient } from "@/app/spaces/new/wizard-client";

export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Tạo chuyến đi mới",
};

export default async function CreateSpacePage() {
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect("/sign-in?next=/spaces/new");
  }

  const { ownedCount, ownedLimit } = await listSpacesForUser({
    accessToken: session.accessToken,
    userId: session.userId,
  });

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <VoyaraLogo href="/spaces" size="sm" />
          <Link
            href="/spaces"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
            <span>Hủy &amp; quay lại</span>
          </Link>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex max-w-[640px] flex-col gap-6 px-4 py-8 sm:px-6"
      >
        <div>
          <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
            Tạo chuyến đi mới
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Thiết lập hành trình theo 3 bước rõ ràng. Tiền tệ gốc sẽ cố định sau khi bạn ghi khoản chi đầu tiên.
          </p>
        </div>

        <CreateSpaceWizardClient
          ownedCount={ownedCount}
          ownedLimit={ownedLimit}
        />
      </main>
    </div>
  );
}
