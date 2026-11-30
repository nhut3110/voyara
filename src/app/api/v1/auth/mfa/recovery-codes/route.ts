import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  consumeRecoveryCodeAndEnterRecoveryMode,
  regenerateMfaRecoveryCodes,
} from "@/server/auth/mfa";
import { sha256Hex } from "@/server/security/crypto";
import {
  createRequestId,
  jsonError,
  jsonSuccess,
  readBoundedJsonBody,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/v1/auth/mfa/recovery-codes -> Regenerates 10 one-time recovery codes (requires AAL2 + recent reauth)
 * PUT  /api/v1/auth/mfa/recovery-codes -> Consumes 1 recovery code during MFA recovery (requires recent Google reauth)
 */
export async function POST(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });
    const codes = await regenerateMfaRecoveryCodes(session);
    return jsonSuccess({ recovery_codes: codes }, { status: 201, requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}

export async function PUT(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
      allowPendingMfaChallenge: true,
      allowRecoveryScoped: true,
    });
    const { parsed } = await readBoundedJsonBody<{ recovery_code: string }>(
      request,
      4096
    );
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
    await consumeRecoveryCodeAndEnterRecoveryMode({
      session,
      recoveryCode: parsed.recovery_code,
      ipKey: sha256Hex(ip),
    });
    return jsonSuccess(
      { recovery_in_progress: true, next_step: "enroll_new_totp" },
      { requestId }
    );
  } catch (err) {
    return jsonError(err, requestId);
  }
}
