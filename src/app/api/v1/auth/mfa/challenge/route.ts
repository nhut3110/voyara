import type { NextRequest } from "next/server";
import {
  attachSessionCookies,
  isRequestSecure,
  requireAuthenticatedSession,
} from "@/server/auth/session";
import { challengeAndVerifyTotpFactor } from "@/server/auth/mfa";
import {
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
      allowPendingMfaChallenge: true,
      allowRecoveryScoped: true,
    });
    const { parsed } = await readBoundedJsonBody<{
      factor_id: string;
      code: string;
    }>(request, 4096);

    const verified = await challengeAndVerifyTotpFactor({
      session,
      factorId: parsed.factor_id,
      code: parsed.code,
      userAgent: request.headers.get("user-agent"),
    });

    const secure = isRequestSecure(new URL(request.url).origin);
    const res = jsonSuccess(
      {
        aal: "aal2",
        csrf_token: verified.rotatedSession.csrfToken,
        recovery_codes: verified.recoveryCodes,
      },
      { requestId }
    );
    attachSessionCookies(res, {
      rawSessionSecret: verified.rotatedSession.rawSessionSecret,
      csrfToken: verified.rotatedSession.csrfToken,
      maxAgeSeconds: verified.rotatedSession.maxAgeSeconds,
      secure,
    });
    return res;
  } catch (err) {
    return jsonError(err, requestId);
  }
}
