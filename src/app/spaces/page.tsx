import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Compass, Plus, ShieldCheck } from "lucide-react";
import { PRIVATE_ROUTE_METADATA } from "@/lib/metadata";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getOrBootstrapProfile } from "@/server/auth/profile";
import {
  listRestorableSpacesForOwner,
  listSpacesForUser,
} from "@/server/spaces/service";
import { listEmailInvitationsForUser } from "@/server/collaboration/inbox";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { VoyaraLogo } from "@/components/shared/voyara-logo";
import { SpaceCard } from "@/components/shared/space-card";
import { SpaceTrash } from "@/components/shared/space-trash";
import { InvitationInbox } from "@/components/shared/invitation-inbox";
import {
  LocaleSwitcher,
  ThemeToggle,
} from "@/components/shared/theme-locale-controls";
import { SignOutButtonClient } from "@/app/spaces/sign-out-button-client";
import { Reveal } from "@/components/motion/reveal";
import { getServerI18n } from "@/i18n/server";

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

  const [, { owned, shared, ownedCount, ownedLimit }, restorable, invitations, { t }, { t: tNav }] =
    await Promise.all([
      getOrBootstrapProfile({
        accessToken: session.accessToken,
        fallbackDisplayName: "Thành viên Voyara",
      }),
      listSpacesForUser({
        accessToken: session.accessToken,
        userId: session.userId,
      }),
      listRestorableSpacesForOwner(session.userId),
      listEmailInvitationsForUser(session.userId),
      getServerI18n("spaces"),
      getServerI18n("nav"),
    ]);

  const isEmpty = owned.length === 0 && shared.length === 0;

  return (
    <div className="min-h-dvh">
      <header className="pt-safe liquid-bar sticky top-0 z-20">
        <div className="mx-auto flex h-15 max-w-6xl items-center justify-between gap-2 px-4 sm:px-6 lg:px-8">
          <VoyaraLogo href="/spaces" size="sm" />
          <div className="flex items-center gap-1">
            <LocaleSwitcher compact />
            <ThemeToggle />
            <Button
              asChild
              variant="ghost"
              size="sm"
              className="rounded-full text-muted-foreground hover:text-foreground"
            >
              <Link href="/account/security" aria-label={tNav("security")}>
                <ShieldCheck className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">{tNav("security")}</span>
              </Link>
            </Button>
            <SignOutButtonClient />
          </div>
        </div>
      </header>

      <main
        id="main-content"
        className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-6 sm:gap-8 sm:px-6 sm:py-8 lg:px-8"
      >
        <Reveal className="flex flex-col gap-6 sm:gap-8">
          <div
            data-reveal
            className="flex items-center justify-between gap-3"
          >
            <h1 className="text-2xl leading-8 font-bold tracking-tight text-foreground sm:text-3xl">
              {t("title")}
            </h1>

            <Button asChild className="shrink-0 gap-1.5 rounded-full px-4 shadow-md">
              <Link href="/spaces/new">
                <Plus className="size-4" aria-hidden="true" />
                <span>{t("createNew")}</span>
              </Link>
            </Button>
          </div>

          <div data-reveal>
            <InvitationInbox invitations={invitations} />
          </div>

          {isEmpty ? (
            <section
              data-reveal
              className="liquid-glass liquid-interactive flex flex-col items-center justify-center gap-4 rounded-3xl px-6 py-14 text-center"
            >
              <div className="liquid-pill flex size-14 items-center justify-center rounded-2xl text-primary">
                <Compass className="size-6" aria-hidden="true" />
              </div>
              <div className="max-w-sm">
                <h2 className="text-lg font-semibold text-foreground">
                  {t("emptyTitle")}
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {t("emptyDesc")}
                </p>
              </div>
              <Button
                asChild
                size="lg"
                className="mt-1 gap-2 rounded-full px-6 shadow-md"
              >
                <Link href="/spaces/new">
                  <Plus className="size-4" aria-hidden="true" />
                  <span>{t("emptyCta")}</span>
                </Link>
              </Button>
            </section>
          ) : (
            <div data-reveal className="flex flex-col gap-8">
              <section
                aria-labelledby="owned-spaces-heading"
                className="flex flex-col gap-3.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h2
                    id="owned-spaces-heading"
                    className="font-code text-xs font-semibold tracking-wider text-muted-foreground uppercase"
                  >
                    {t("ownedSection", { count: ownedCount })}
                  </h2>
                  {ownedCount >= ownedLimit && (
                    <Badge variant="warning">
                      {ownedCount}/{ownedLimit}
                    </Badge>
                  )}
                </div>

                {owned.length > 0 ? (
                  <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {owned.map((sp, i) => (
                      <div
                        key={sp.id}
                        style={{ "--i": i } as React.CSSProperties}
                      >
                        <SpaceCard space={sp} />
                      </div>
                    ))}
                  </div>
                ) : null}
              </section>

              {shared.length > 0 && (
                <section
                  aria-labelledby="shared-spaces-heading"
                  className="flex flex-col gap-3.5"
                >
                  <h2
                    id="shared-spaces-heading"
                    className="font-code text-xs font-semibold tracking-wider text-muted-foreground uppercase"
                  >
                    {t("sharedSection", { count: shared.length })}
                  </h2>
                  <div className="stagger grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {shared.map((sp, i) => (
                      <div
                        key={sp.id}
                        style={{ "--i": i } as React.CSSProperties}
                      >
                        <SpaceCard space={sp} />
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          <div data-reveal>
            <SpaceTrash spaces={restorable} />
          </div>
        </Reveal>
      </main>
    </div>
  );
}
