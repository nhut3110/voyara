import { NextResponse, type NextRequest } from "next/server";
import { getServerAuthProviderRegistry } from "@/server/auth/providers/registry";
import {
  attachSessionCookies,
  createOrRotateWebSession,
  getCookieNames,
  isRequestSecure,
} from "@/server/auth/session";
import { bootstrapUserProfile } from "@/server/auth/profile";
import { getPrivatePgPool } from "@/server/db/private-pg";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const url = new URL(request.url);
  const requestOrigin = url.origin;
  const secure = isRequestSecure(requestOrigin);
  const names = getCookieNames(secure);

  const errorParam = url.searchParams.get("error");
  if (errorParam) {
    const signInErr = new URL("/sign-in?error=oauth_cancelled", requestOrigin);
    return NextResponse.redirect(signInErr);
  }

  const code = url.searchParams.get("code") ?? "";
  const correlationCookie =
    request.cookies.get(names.oauthNonce)?.value ||
    request.cookies.get("__Host-voyara_oauth")?.value ||
    request.cookies.get("voyara_oauth")?.value ||
    "";
  const [state = "", browserNonce = ""] = correlationCookie.split(".");

  try {
    const adapter = getServerAuthProviderRegistry().getEnabledOrThrow("google");
    const completed = await adapter.completeCallback({
      code,
      state,
      browserNonce,
    });

    const factors = await getPrivatePgPool().query(
      "SELECT 1 FROM auth.mfa_factors WHERE user_id = $1 AND status::text = 'verified' LIMIT 1",
      [completed.identity.authUserId]
    );
    if (completed.identity.aal === "aal2" || factors.rowCount === 0) await bootstrapUserProfile({
      accessToken: completed.tokens.accessToken,
      displayNameCandidate: completed.identity.displayNameCandidate,
    });

    const sessionIssued = await createOrRotateWebSession({
      userId: completed.identity.authUserId,
      authSessionId: completed.identity.authSessionId,
      aal: completed.identity.aal,
      tokens: completed.tokens,
      markReauthVerified: completed.intent === "reauth",
      previousSessionHashToRevoke: completed.sessionHashToUpgrade,
      userAgent: request.headers.get("user-agent"),
    });

    const targetUrl = new URL(completed.returnPath, requestOrigin);
    const response = NextResponse.redirect(targetUrl);
    attachSessionCookies(response, {
      rawSessionSecret: sessionIssued.rawSessionSecret,
      csrfToken: sessionIssued.csrfToken,
      maxAgeSeconds: sessionIssued.maxAgeSeconds,
      secure,
    });
    response.cookies.set(names.oauthNonce, "", {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  } catch {
    const fallbackUrl = new URL("/sign-in?error=callback_failed", requestOrigin);
    const response = NextResponse.redirect(fallbackUrl);
    response.cookies.set(names.oauthNonce, "", {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    return response;
  }
}
