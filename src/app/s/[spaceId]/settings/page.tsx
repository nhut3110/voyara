import { notFound, redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { getOwnerSpaceAiSettings } from "@/server/ai/settings";
import { getOwnerGoogleSheetsStatus } from "@/server/integrations/google-sheets/service";
import { SpaceSettingsClient } from "@/app/s/[spaceId]/settings/settings-client";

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

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
          Cài đặt chuyến đi
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Quản lý thông tin hành trình, thành viên, cấu hình AI và kết nối Google Sheets.
        </p>
      </div>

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
