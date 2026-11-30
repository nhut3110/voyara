import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getAuthorizedSpaceDetail } from "@/server/spaces/service";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await context.params;
    const space = await getAuthorizedSpaceDetail({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    return jsonSuccess({ members: space.members }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
