import { publicAiStatus } from "@/server/ai/provider-privacy";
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
    return jsonSuccess({...publicAiStatus(status,{userId:session.userId,spaceId}),allow_editors:status.allowEditors,daily_turn_limit:status.dailyTurnLimit,cooldown_ms:0});
  } catch (err) {
    return jsonError(err);
  }
}
