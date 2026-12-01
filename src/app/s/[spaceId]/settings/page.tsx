import { notFound, redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getOwnerSpaceAiSettings } from "@/server/ai/settings";
import { getOwnerGoogleSheetsStatus } from "@/server/integrations/google-sheets/service";
import { SpaceSettingsClient } from "@/app/s/[spaceId]/settings/settings-client";
import { getServerI18n } from "@/i18n/server";

export default async function SpaceSettingsPage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(`/s/${spaceId}/settings`)}`);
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

  const isOwner = space.role === "owner";

  const [aiSettings, sheetsStatus] = isOwner
    ? await Promise.all([
        getOwnerSpaceAiSettings({
          accessToken: session.accessToken,
          userId: session.userId,
          spaceId,
        }),
        getOwnerGoogleSheetsStatus({
          accessToken: session.accessToken,
          userId: session.userId,
          spaceId,
        }),
      ])
    : [null, null];

  const { t } = await getServerI18n("settings");

  return (
    <div className="mx-auto flex w-full max-w-3xl min-w-0 flex-col gap-4 sm:gap-5">
      <h1 className="text-xl leading-7 font-bold tracking-tight text-foreground sm:text-2xl sm:leading-8">
        {t("title")}
      </h1>

      <SpaceSettingsClient
        space={space}
        actorUserId={session.userId}
        isRecentReauth={session.isRecentReauth}
        initialAiSettings={aiSettings}
        initialSheetsStatus={sheetsStatus}
      />
    </div>
  );
}
