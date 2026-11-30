import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { runBoundedAiChatTurn } from "@/server/ai/assistant";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
  requireIdempotencyKey,
} from "@/server/http/api-response";

const messageSchema = z.object({
  message: z.string().trim().min(1).max(4000),
  selected_attachment_ids: z.array(z.string().uuid()).max(10).optional(),
});

export async function POST(
  request: NextRequest,
  context: {
    params: Promise<{ spaceId: string; conversationId: string }>;
  }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const idempotencyKey = requireIdempotencyKey(request);
    const { spaceId, conversationId } = await context.params;
    const { parsed, rawBody } = await readBoundedJsonBody(request, 8192);
    const body = messageSchema.parse(parsed);
    const result = await runBoundedAiChatTurn({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      conversationId,
      idempotencyKey,
      rawPayloadForHash: rawBody,
      userMessage: body.message,
      selectedAttachmentIds: body.selected_attachment_ids,
    });
    return jsonSuccess(result);
  } catch (err) {
    return jsonError(err);
  }
}
