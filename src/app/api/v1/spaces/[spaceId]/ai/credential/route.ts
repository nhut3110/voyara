import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { removeOwnerSpaceAiCredential } from "@/server/ai/settings";
import { jsonError, jsonSuccess } from "@/server/http/api-response";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });
    const { spaceId } = await context.params;
    const result = await removeOwnerSpaceAiCredential({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    return jsonSuccess(result);
  } catch (err) {
    return jsonError(err);
  }
}
