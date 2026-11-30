import type { NextRequest } from "next/server";
import {
  getCookieNames,
  isRequestSecure,
  requireAuthenticatedSession,
} from "@/server/auth/session";
import { purgeInviteContextHandle } from "@/server/collaboration/service";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const requestId = createRequestId();
  try {
    await requireAuthenticatedSession(request, { requireCsrf: true });
    const secure = isRequestSecure(new URL(request.url).origin);
    const names = getCookieNames(secure);
    const handle =
      request.cookies.get(names.inviteContext)?.value ||
      request.cookies.get("__Host-voyara_invite")?.value ||
      request.cookies.get("voyara_invite")?.value;

    // INVITE-03: Declining clears ONLY this user's pending context without revoking the link globally!
    await purgeInviteContextHandle(handle);

    const res = jsonSuccess({ declined: true }, { requestId });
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
