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
    <div className="mx-auto flex w-full min-w-0 max-w-3xl flex-col">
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
