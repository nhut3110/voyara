import { notFound, redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getSpaceAnalyticsReport } from "@/server/analytics/service";
import { AnalyticsClient } from "@/app/s/[spaceId]/analytics/analytics-client";
import { getServerI18n } from "@/i18n/server";

export default async function SpaceAnalyticsPage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(`/s/${spaceId}/analytics`)}`);
  }

  let initialReport;
  try {
    initialReport = await getSpaceAnalyticsReport({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      filters: {},
    });
  } catch {
    notFound();
  }

  const { t } = await getServerI18n("analytics");

  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-4">
      <h1 className="text-xl leading-7 font-bold tracking-tight text-foreground sm:text-2xl">
        {t("title")}
      </h1>

      <AnalyticsClient spaceId={spaceId} initialReport={initialReport} />
    </div>
  );
}
