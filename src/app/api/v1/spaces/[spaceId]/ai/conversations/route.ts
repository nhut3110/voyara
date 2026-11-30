import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  createActorAiConversation,
  listActorAiConversations,
} from "@/server/ai/assistant";
import {
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

const createConvSchema = z.object({
  title: z.string().max(120).optional(),
  selected_attachment_ids: z.array(z.string().uuid()).max(10).optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await context.params;
    const conversations = await listActorAiConversations({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    return jsonSuccess({ conversations });
  } catch (err) {
    return jsonError(err);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody(request, 8192);
    const body = createConvSchema.parse(parsed ?? {});
    const created = await createActorAiConversation({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      title: body.title,
      selectedAttachmentIds: body.selected_attachment_ids,
    });
    return jsonSuccess(created, { status: 201 });
  } catch (err) {
    return jsonError(err);
  }
}
