import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { listPendingOwnershipTransfersForUser } from "@/server/collaboration/service";
import { createUserSupabaseClient } from "@/server/db/supabase";
import {
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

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
    const all = await listPendingOwnershipTransfersForUser(session.userId);
    return jsonSuccess(
      { transfers: all.filter((t) => t.space_id === spaceId) },
      { requestId }
    );
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });
    const { spaceId } = await context.params;
    const { parsed } = await readBoundedJsonBody<{
      to_user_id: string;
      expected_space_version: number;
    }>(request, 4096);

    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc(
      "rpc_create_ownership_transfer",
      {
        p_space_id: spaceId,
        p_to_user_id: parsed.to_user_id,
        p_expected_space_version: parsed.expected_space_version,
      }
    );
    if (error) throw new Error(error.message);
    return jsonSuccess({ transfer: data }, { status: 201, requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
