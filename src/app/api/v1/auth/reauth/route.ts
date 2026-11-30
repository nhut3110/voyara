import { NextResponse, type NextRequest } from "next/server";
import { getServerEnv } from "@/server/env";
import {
  getCookieNames,
  isRequestSecure,
  requireAuthenticatedSession,
} from "@/server/auth/session";
import { getServerAuthProviderRegistry } from "@/server/auth/providers/registry";
import {
  createRequestId,
  jsonError,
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
    const env = getServerEnv();
    const requestOrigin = new URL(request.url).origin;
    const secure = isRequestSecure(requestOrigin);
    const names = getCookieNames(secure);

    // Fetch current verified Google provider_sub from Supabase Auth user so callback enforces exact Google sub match
    const userRes = await fetch(`${env.supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${session.accessToken}`,
        apikey: env.supabasePublishableKey,
      },
      cache: "no-store",
    });

    let expectedSub: string | null = null;
    if (userRes.ok) {
      const u = (await userRes.json()) as {
        identities?: Array<{ provider?: string; id?: string }>;
      };
      expectedSub =
        u.identities?.find((i) => i.provider === "google")?.id ?? null;
    }

    const { parsed } = await readBoundedJsonBody<{ return_path?: string }>(
      request,
      4096
    );
    const adapter = getServerAuthProviderRegistry().getEnabledOrThrow("google");
    const started = await adapter.start({
      intent: "reauth",
      returnPath: parsed?.return_path ?? "/account/security",
      currentSessionHash: session.sessionHash,
      expectedUserId: session.userId,
      expectedProviderSub: expectedSub,
      requestOrigin,
    });

    const res = NextResponse.json(
      {
        data: { authorize_url: started.authorizeUrl },
        request_id: requestId,
      },
      {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      }
    );

    res.cookies.set(names.oauthNonce, started.browserNonce, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });

    return res;
  } catch (err) {
    return jsonError(err, requestId);
  }
}
