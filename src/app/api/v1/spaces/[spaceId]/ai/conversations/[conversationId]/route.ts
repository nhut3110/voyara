import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  deleteActorAiConversation,
  getActorAiConversationWithMessages,
} from "@/server/ai/assistant";
import { jsonError, jsonSuccess } from "@/server/http/api-response";

export async function GET(
  request: NextRequest,
  context: {
    params: Promise<{ spaceId: string; conversationId: string }>;
  }
) {
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId, conversationId } = await context.params;
    const data = await getActorAiConversationWithMessages({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      conversationId,
    });
    return jsonSuccess(data);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  request: NextRequest,
  context: {
    params: Promise<{ spaceId: string; conversationId: string }>;
  }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, conversationId } = await context.params;
    const data = await deleteActorAiConversation({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      conversationId,
    });
    return jsonSuccess(data);
  } catch (err) {
    return jsonError(err);
  }
}
