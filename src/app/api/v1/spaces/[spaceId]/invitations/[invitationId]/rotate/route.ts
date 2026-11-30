import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { rotateShareLinkInvitation } from "@/server/collaboration/service";
import { createUserSupabaseClient } from "@/server/db/supabase";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; invitationId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, invitationId } = await context.params;
    const rotated = await rotateShareLinkInvitation({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
      invitationId,
      requestOrigin: new URL(request.url).origin,
    });
    return jsonSuccess(rotated, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; invitationId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, invitationId } = await context.params;
    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc("rpc_revoke_invitation", {
      p_space_id: spaceId,
      p_invitation_id: invitationId,
    });
    if (error) throw new Error(error.message);
    return jsonSuccess(data, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
