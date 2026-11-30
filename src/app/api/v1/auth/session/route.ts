import type { NextRequest } from "next/server";
import { getOptionalAuthenticatedSession } from "@/server/auth/session";
import { getOwnProfile } from "@/server/auth/profile";
import { getServerAuthProviderRegistry } from "@/server/auth/providers/registry";
import { createRequestId, jsonError, jsonSuccess } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await getOptionalAuthenticatedSession(request);
    if (!session) {
      return jsonSuccess(
        {
          authenticated: false,
          enabled_providers:
            getServerAuthProviderRegistry().listEnabledDescriptors(),
        },
        { requestId }
      );
    }

    const profile =
      session.mfaRequired && session.aal !== "aal2"
        ? null
        : await getOwnProfile(session.accessToken, session.userId);

    return jsonSuccess(
      {
        authenticated: true,
        user_id: session.userId,
        profile,
        csrf_token: session.csrfToken,
        aal: session.aal,
        mfa_required: session.mfaRequired,
        mfa_challenge_pending: session.mfaRequired && session.aal !== "aal2",
        recovery_in_progress: session.recoveryInProgress || session.recoveryScoped,
        is_recent_reauth: session.isRecentReauth,
        reauth_verified_at: session.reauthVerifiedAt?.toISOString() ?? null,
        idle_expires_at: session.idleExpiresAt.toISOString(),
      },
      { requestId }
    );
  } catch (err) {
    return jsonError(err, requestId);
  }
}
