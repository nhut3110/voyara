import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { createUserSupabaseClient } from "@/server/db/supabase";
import {
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; memberUserId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, memberUserId } = await context.params;
    const { parsed } = await readBoundedJsonBody<{ role: "editor" | "viewer" }>(
      request,
      4096
    );
    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc("rpc_update_member_role", {
      p_space_id: spaceId,
      p_target_user_id: memberUserId,
      p_new_role: parsed.role,
    });
    if (error) throw new Error(error.message);
    return jsonSuccess({ member: data }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string; memberUserId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId, memberUserId } = await context.params;
    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc("rpc_remove_member", {
      p_space_id: spaceId,
      p_target_user_id: memberUserId,
    });
    if (error) throw new Error(error.message);
    return jsonSuccess({ removed: data }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
