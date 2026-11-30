import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { createUserSupabaseClient } from "@/server/db/supabase";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ transferId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { transferId } = await context.params;
    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc(
      "rpc_accept_ownership_transfer",
      {
        p_transfer_id: transferId,
      }
    );
    if (error) throw new Error(error.message);
    return jsonSuccess({ result: data }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ transferId: string }> }
) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { transferId } = await context.params;
    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc(
      "rpc_cancel_ownership_transfer",
      {
        p_transfer_id: transferId,
      }
    );
    if (error) throw new Error(error.message);
    return jsonSuccess(data, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
