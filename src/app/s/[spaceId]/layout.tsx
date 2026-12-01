import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getOrBootstrapProfile } from "@/server/auth/profile";
import { TripsHeader } from "@/components/shared/trips-header";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { SpaceNavigationProvider, SpaceRouteContent } from "@/components/shared/space-navigation";
import { SpaceCollaboration } from "@/components/shared/space-collaboration";
import {
  DesktopSpaceSidebar,
  MobileBottomNav,
} from "@/components/shared/space-shell-nav";

export const metadata: Metadata = PRIVATE_ROUTE_METADATA;

export default async function SpaceLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const session = await getOptionalAuthenticatedSession();

  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(`/s/${spaceId}/overview`)}`);
  }
  if (session.mfaRequired && session.aal !== "aal2") {
    redirect("/account/security?challenge=required");
  }

  let space;
  try {
    space = await getAuthorizedSpaceDetail({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
  } catch {
    notFound();
  }

  const profile = await getOrBootstrapProfile({ accessToken: session.accessToken, userId: session.userId, fallbackDisplayName: "Thành viên Voyara" });

  return (
    <SpaceNavigationProvider>
    <TripsHeader displayName={profile.display_name} />
    <div className="flex min-h-dvh">
      <DesktopSpaceSidebar
        spaceId={space.id}
        userId={session.userId}
        spaceName={space.name}
        role={space.role}
        status={space.status}
      />

      <div className="flex min-w-0 flex-1 flex-col lg:mr-3 lg:bg-background/65">
        <SpaceCollaboration spaceId={space.id}>
        <main
          id="main-content"
          className="pb-safe-nav mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 sm:py-5 lg:px-8 lg:pb-10"
        >
          <SpaceRouteContent userId={session.userId} spaceId={space.id}>{children}</SpaceRouteContent>
        </main>

        <MobileBottomNav spaceId={space.id} userId={session.userId} />
        </SpaceCollaboration>
      </div>
    </div>
    </SpaceNavigationProvider>
  );
}
