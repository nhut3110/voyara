import { notFound, redirect } from "next/navigation";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { resolveSpaceAiStatus } from "@/server/ai/settings";
import { listActorAiConversations } from "@/server/ai/assistant";
import { AssistantClient } from "@/app/s/[spaceId]/assistant/assistant-client";

export default async function SpaceAssistantPage({
  params,
}: {
  params: Promise<{ spaceId: string }>;
}) {
  const { spaceId } = await params;
  const session = await getOptionalAuthenticatedSession();
  if (!session) {
    redirect(`/sign-in?next=${encodeURIComponent(`/s/${spaceId}/assistant`)}`);
  }

  let space, aiStatus, conversations;
  try {
    [space, aiStatus, conversations] = await Promise.all([
      getAuthorizedSpaceDetail({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
      }),
      resolveSpaceAiStatus({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
      }),
      listActorAiConversations({
        accessToken: session.accessToken,
        userId: session.userId,
        spaceId,
      }),
    ]);
  } catch {
    notFound();
  }

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-[1.75rem] leading-9 font-semibold text-foreground">
          Trợ lý chi tiêu AI
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Ghi nhanh bằng lời tự nhiên hoặc hỏi đáp về chi tiêu chuyến đi. Mọi khoản đề xuất đều chờ bạn bấm xác nhận lưu.
        </p>
      </div>

      <AssistantClient
        spaceId={space.id}
        homeCurrencyCode={space.home_currency_code}
        role={space.role}
        initialStatus={{
          mode: aiStatus.mode,
          available: aiStatus.available,
          unavailable_reason: aiStatus.unavailableReason,
          source: aiStatus.source,
          provider_origin: aiStatus.providerOrigin,
          model_id: aiStatus.modelId,
          user_has_consent: aiStatus.userHasConsent,
        }}
        initialConversations={conversations}
      />
    </div>
  );
}
