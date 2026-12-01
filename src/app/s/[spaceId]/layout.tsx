import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { SpaceCollaboration } from "@/components/shared/space-collaboration";
import {
  DesktopSpaceSidebar,
  MobileBottomNav,
  SpaceTopHeader,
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

  return (
    <div className="flex min-h-dvh">
      <DesktopSpaceSidebar
        spaceId={space.id}
        spaceName={space.name}
        role={space.role}
        status={space.status}
      />

      <div className="flex min-w-0 flex-1 flex-col lg:my-3 lg:mr-3 lg:overflow-clip lg:rounded-3xl lg:border lg:border-hairline lg:bg-background/65 lg:shadow-[var(--shadow-card)]">
        <SpaceTopHeader
          spaceId={space.id}
          spaceName={space.name}
          role={space.role}
          status={space.status}
        />
        <SpaceCollaboration spaceId={space.id} />

        <main
          id="main-content"
          className="pb-safe-nav mx-auto w-full max-w-[1440px] flex-1 px-4 py-4 sm:px-6 sm:py-5 lg:px-8 lg:pb-10"
        >
          {children}
        </main>

        <MobileBottomNav spaceId={space.id} />
      </div>
    </div>
  );
}
