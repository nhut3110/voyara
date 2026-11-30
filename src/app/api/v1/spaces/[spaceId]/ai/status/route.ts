import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { resolveSpaceAiStatus } from "@/server/ai/settings";
import { jsonError, jsonSuccess } from "@/server/http/api-response";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await context.params;
    const status = await resolveSpaceAiStatus({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    return jsonSuccess({
      mode: status.mode,
      available: status.available,
      unavailable_reason: status.unavailableReason,
      source: status.source,
      provider_registry_id: status.providerRegistryId,
      provider_origin: status.providerOrigin,
      model_id: status.modelId,
      allow_editors: status.allowEditors,
      daily_turn_limit: status.dailyTurnLimit,
      user_has_consent: status.userHasConsent,
      cooldown_ms: status.source === "platform_default" ? 5000 : 0,
    });
  } catch (err) {
    return jsonError(err);
  }
}
