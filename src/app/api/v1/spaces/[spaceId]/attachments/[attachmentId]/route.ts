import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { deleteAuthorizedAttachment } from "@/server/media/service";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; attachmentId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, attachmentId } = await context.params;
    const deleted = await deleteAuthorizedAttachment({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      attachmentId,
    });
    return jsonSuccess({ deleted }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
