"use client";
import Link from "next/link";
import { Compass, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SpaceCard } from "@/components/shared/space-card";
import { SpaceTrash } from "@/components/shared/space-trash";
import { InvitationInbox } from "@/components/shared/invitation-inbox";
import { TripsPageSkeleton } from "@/components/shared/trip-page-skeletons";
import { useAppTranslations } from "@/i18n/client";
import { useTripsDashboard } from "@/lib/trips-query";
import { ClientApiError } from "@/lib/api-client";

export function TripsListClient({ userId }: { userId: string }) {
  const query = useTripsDashboard(userId);
  const error = query.error;
  if (error instanceof ClientApiError && (error.status === 401 || error.status === 403)) {
    return <main id="main-content" className="mx-auto max-w-6xl p-6"><a href="/sign-in?next=/spaces">Sign in / Đăng nhập</a></main>;
  }
  if (!query.data) {
    if (query.isError) return <main id="main-content" className="mx-auto max-w-6xl p-6"><p role="alert">Unable to load trips / Chưa tải được chuyến đi.</p><Button onClick={() => void query.refetch()}>Retry / Thử lại</Button></main>;
    return <TripsPageSkeleton />;
  }
  return <TripsListContent data={query.data} />;
}
function TripsListContent({ data }: { data: import("@/lib/trips-query").TripsDashboard }) {
  const { owned, shared, ownedCount, ownedLimit, restorable, invitations } = data;
  const t = useAppTranslations("spaces");
  const isEmpty = owned.length === 0 && shared.length === 0;

  return (
    <>
      <main
        id="main-content"
        className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-7 sm:gap-8 sm:px-6 sm:py-10 lg:px-8"
      >
        <div className="flex flex-col gap-6 sm:gap-8">
          <div
            data-reveal
            className="flex items-center justify-between gap-3"
          >
            <h1 className="text-2xl leading-8 font-bold tracking-tight text-foreground sm:text-3xl">
              {t("title")}
            </h1>

            <Button asChild className="min-h-11 shrink-0 gap-2 rounded-xl px-4">
              <Link href="/spaces/new" prefetch={true}>
                <Plus className="size-4" aria-hidden="true" />
                <span>{t("createNew")}</span>
              </Link>
            </Button>
          </div>

          {invitations.length > 0 && <div data-reveal><InvitationInbox invitations={invitations} /></div>}

          {isEmpty ? (
            <section
              data-reveal
              className="flex flex-col items-center justify-center gap-4 rounded-2xl border border-border bg-card px-6 py-14 text-center"
            >
              <div className="flex size-14 bg-secondary items-center justify-center rounded-2xl text-primary">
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
                className="mt-1 gap-2 rounded-xl px-6"
              >
                <Link href="/spaces/new" prefetch={true}>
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
                    className="text-sm font-semibold text-foreground"
                  >
                    {t("ownedTitle")}
                  </h2>
                  <span className="text-xs tabular-nums text-muted-foreground">{ownedCount}/{ownedLimit}</span>
                </div>

                {owned.length > 0 ? (
                  <div className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {owned.map((sp) => (
                      <div
                        key={sp.id}
                        className="min-w-0"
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
                    className="text-sm font-semibold text-foreground"
                  >
                    {t("sharedSection", { count: shared.length })}
                  </h2>
                  <div className="grid auto-rows-fr gap-4 md:grid-cols-2 xl:grid-cols-3">
                    {shared.map((sp) => (
                      <div
                        key={sp.id}
                        className="min-w-0"
                      >
                        <SpaceCard space={sp} />
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {restorable.length > 0 && <div data-reveal className="border-t border-border pt-5"><SpaceTrash spaces={restorable} /></div>}
        </div>
      </main>
    </>
  );
}
