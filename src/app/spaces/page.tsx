import { SpaceTrash } from "@/components/shared/space-trash";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Plus, Compass, ShieldCheck } from "lucide-react";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getOrBootstrapProfile } from "@/server/auth/profile";
import { listSpacesForUser, listRestorableSpacesForOwner } from "@/server/spaces/service";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { SpaceCard } from "@/components/shared/space-card";
import { SignOutButtonClient } from "@/app/spaces/sign-out-button-client";
import { listEmailInvitationsForUser } from "@/server/collaboration/inbox";
import { InvitationInbox } from "@/components/shared/invitation-inbox";

export const metadata: Metadata = {
  ...PRIVATE_ROUTE_METADATA,
  title: "Chuyến đi của bạn",
};

export default async function SpacesListPage() {
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect("/sign-in?next=/spaces");
  }
  if (session.mfaRequired && session.aal !== "aal2") {
    redirect("/account/security?challenge=required");
  }

  await getOrBootstrapProfile({
    accessToken: session.accessToken,
    fallbackDisplayName: "Thành viên Voyara",
  });

  const { owned, shared, ownedCount, ownedLimit } = await listSpacesForUser({
    accessToken: session.accessToken,
    userId: session.userId,
  });

  const restorable = await listRestorableSpacesForOwner(session.userId);
  const isEmpty = owned.length === 0 && shared.length === 0;
  const invitations = await listEmailInvitationsForUser(session.userId);

  return (
    <div className="min-h-dvh bg-background">
      <header className="border-b border-border bg-card">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-4 px-4 py-3.5 sm:px-6 lg:px-8">
          <VoyaraLogo href="/spaces" size="md" subtitle="Sổ chi tiêu du lịch" />
          <div className="flex items-center gap-2">
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="min-h-11 gap-1.5 text-muted-foreground hover:text-foreground"
            >
              <Link href="/account/security">
                <ShieldCheck className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">Bảo mật</span>
              </Link>
            </Button>
            <SignOutButtonClient />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex max-w-[1440px] flex-col gap-10 px-4 py-8 sm:px-6 lg:px-8"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground md:text-[2rem] md:leading-10">
              Chuyến đi của bạn
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Những nơi đã đến, và cả những nơi đang chờ.
            </p>
          </div>

          <Button asChild className="min-h-11 gap-2 px-5">
            <Link href="/spaces/new">
              <Plus className="size-4" aria-hidden="true" />
              <span>Tạo chuyến đi mới</span>
            </Link>
          </Button>
        </div>

        <InvitationInbox invitations={invitations} />
        {isEmpty ? (
          <section className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-card px-6 py-16 text-center">
            <div className="flex size-14 items-center justify-center rounded-2xl bg-secondary text-secondary-foreground">
              <Compass className="size-7" aria-hidden="true" />
            </div>
            <div className="max-w-md">
              <h2 className="text-xl font-semibold text-foreground">
                Đi đâu tiếp theo?
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Tạo chuyến đi để bắt đầu ghi lại những khoản chi.
              </p>
            </div>
            <Button asChild size="lg" className="mt-2 min-h-12 gap-2 px-6">
              <Link href="/spaces/new">
                <Plus className="size-4" aria-hidden="true" />
                <span>Tạo chuyến đi đầu tiên</span>
              </Link>
            </Button>
          </section>
        ) : (
          <div className="flex flex-col gap-10">
            <section
              aria-labelledby="owned-spaces-heading"
              className="flex flex-col gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <h2
                  id="owned-spaces-heading"
                  className="text-[1.375rem] leading-[1.875rem] font-semibold text-foreground"
                >
                  Của bạn ({ownedCount}/{ownedLimit})
                </h2>
                {ownedCount >= ownedLimit && (
                  <Badge
                    variant="outline"
                    className="bg-warning text-warning-foreground"
                  >
                    Đã dùng đủ {ownedLimit}/{ownedLimit} suất sở hữu
                  </Badge>
                )}
              </div>

              {owned.length === 0 ? (
                <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
                  Bạn chưa tự tạo chuyến đi nào.
                </p>
              ) : (
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {owned.map((sp) => (
                    <SpaceCard key={sp.id} space={sp} />
                  ))}
                </div>
              )}
            </section>

            <section
              aria-labelledby="shared-spaces-heading"
              className="flex flex-col gap-4"
            >
              <h2
                id="shared-spaces-heading"
                className="text-[1.375rem] leading-[1.875rem] font-semibold text-foreground"
              >
                Được chia sẻ ({shared.length})
              </h2>

              {shared.length === 0 ? (
                <p className="rounded-xl border border-border bg-card p-5 text-sm text-muted-foreground">
                  Chưa có chuyến đi nào được bạn đồng hành chia sẻ với bạn.
                </p>
              ) : (
                <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                  {shared.map((sp) => (
                    <SpaceCard key={sp.id} space={sp} />
                  ))}
                </div>
              )}
            </section>
          </div>
        )}
        <SpaceTrash spaces={restorable} />
      </main>
    </div>
  );
}
