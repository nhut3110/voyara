import type { NextRequest } from "next/server";
import {
  getCookieNames,
  isRequestSecure,
  requireAuthenticatedSession,
} from "@/server/auth/session";
import {
  purgeInviteContextHandle,
  readInviteTokenFromHandle,
} from "@/server/collaboration/service";
import { createUserSupabaseClient } from "@/server/db/supabase";
import { sha256Hex } from "@/server/security/crypto";
import {
  AppError,
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
  requireIdempotencyKey,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
    });
    const idempotencyKey = requireIdempotencyKey(request);
    const { parsed, rawBody } = await readBoundedJsonBody<{ token?: string }>(
      request,
      4096
    );
    const requestOrigin = new URL(request.url).origin;
    const secure = isRequestSecure(requestOrigin);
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
        message: "Liên kết mời không hợp lệ hoặc đã hết hạn.",
        status: 422,
      });
    }

    const supabase = createUserSupabaseClient(session.accessToken);
    const { data, error } = await supabase.rpc("rpc_accept_invitation", {
      p_idempotency_key: idempotencyKey,
      p_payload_hash: sha256Hex(rawBody || rawToken),
      p_token_hash: sha256Hex(rawToken),
    });

    if (error) throw new Error(error.message);

    await purgeInviteContextHandle(handle);
    const res = jsonSuccess({ result: data }, { requestId });
    res.cookies.set(names.inviteContext, "", {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return res;
  } catch (err) {
    return jsonError(err, requestId);
  }
}
