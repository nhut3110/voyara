import type { Metadata } from "next";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { InviteAcceptClient } from "@/app/invites/accept/invite-accept-client";
import { resolveServerLocale } from "@/i18n/server";

export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Trip invitation",
};

export default async function InviteAcceptPage() {
  const session = await getOptionalAuthenticatedSession();
  const locale = await resolveServerLocale();
  const isEn = locale === "en";

  return (
    <main
      id="main-content"
      className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-8 px-4 py-12"
    >
      <div className="flex flex-col items-center gap-3 text-center">
        <VoyaraLogo href="/" size="md" />
        <h1 className="text-[1.75rem] leading-9 font-semibold tracking-tight text-foreground">
          {isEn ? "Invitation to join trip" : "Lời mời tham gia chuyến đi"}
        </h1>
      </div>

      <InviteAcceptClient isAuthenticated={Boolean(session)} />
    </main>
  );
}
