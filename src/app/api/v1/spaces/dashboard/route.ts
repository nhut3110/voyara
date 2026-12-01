import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { listRestorableSpacesForOwner, listSpacesForUser } from "@/server/spaces/service";
import { listEmailInvitationsForUser } from "@/server/collaboration/inbox";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    const [spaces, restorable, invitations] = await Promise.all([
      listSpacesForUser({ accessToken: session.accessToken, userId: session.userId }),
      listRestorableSpacesForOwner(session.userId),
      listEmailInvitationsForUser(session.userId),
    ]);
    return jsonSuccess({ userId: session.userId, ...spaces, restorable, invitations }, { requestId });
  } catch (error) { return jsonError(error, requestId); }
}
