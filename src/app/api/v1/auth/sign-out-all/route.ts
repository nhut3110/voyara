import type { NextRequest } from "next/server";
import {
  clearSessionCookies,
  isRequestSecure,
  requireAuthenticatedSession,
  revokeAllUserWebSessions,
} from "@/server/auth/session";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      allowPendingMfaChallenge: true,
      allowRecoveryScoped: true,
    });
    await revokeAllUserWebSessions(session);
    const res = jsonSuccess({ signed_out_all: true }, { requestId });
    clearSessionCookies(res, isRequestSecure(new URL(request.url).origin));
    return res;
  } catch (err) {
    return jsonError(err, requestId);
  }
}
