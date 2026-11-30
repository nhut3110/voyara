import type { NextRequest } from "next/server";
import { getCookieNames, isRequestSecure, requireAuthenticatedSession } from "@/server/auth/session";
import { readInviteTokenFromHandle } from "@/server/collaboration/service";
import { createUserSupabaseClient } from "@/server/db/supabase";
import { sha256Hex } from "@/server/security/crypto";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const { parsed } = await readBoundedJsonBody<{ token?: string }>(
      request,
      4096
    );
    const secure = isRequestSecure(new URL(request.url).origin);
    const names = getCookieNames(secure);
    const handle =
      request.cookies.get(names.inviteContext)?.value ||
      request.cookies.get("__Host-voyara_invite")?.value ||
      request.cookies.get("voyara_invite")?.value;

    const rawToken =
      parsed?.token?.trim() || (await readInviteTokenFromHandle(handle));

    if (!rawToken) {
      throw new AppError({
        code: "INVITATION_INVALID",
        message: "Không tìm thấy thông tin lời mời đang chờ.",
        status: 422,
      });
    }

    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc("rpc_inspect_invitation", {
      p_token_hash: sha256Hex(rawToken),
    });
    if (error) throw new Error(error.message);

    return jsonSuccess({ preview: data }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
