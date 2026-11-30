import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { createUserSupabaseClient } from "@/server/db/supabase";
import {
  createRequestId,
  jsonError,
  jsonSuccess,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { spaceId } = await context.params;
    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc("rpc_restore_space", {
      p_space_id: spaceId,
    });
    if (error) throw new Error(error.message);
    return jsonSuccess({ space: data }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
