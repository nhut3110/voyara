import { NextResponse, type NextRequest } from "next/server";
import {
  constantTimeEqualStrings,
  sha256Hex,
} from "@/server/security/crypto";
import { getCookieNames, isRequestSecure } from "@/server/auth/session";
import { getServerAuthProviderRegistry } from "@/server/auth/providers/registry";
import { getPrivatePgPool } from "@/server/db/private-pg";
import {
  AppError,
  createRequestId,
  jsonError,
  readBoundedJsonBody,
  verifyExactOrigin,
} from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const requestId = createRequestId();
  try {
    verifyExactOrigin(request);
    const requestOrigin = new URL(request.url).origin;
    const secure = isRequestSecure(requestOrigin);
    const names = getCookieNames(secure);

    const preCsrfCookieHash =
      request.cookies.get(names.preAuthCsrf)?.value ||
      request.cookies.get("__Host-voyara_pre_csrf")?.value ||
      request.cookies.get("voyara_pre_csrf")?.value;
    const submittedCsrf = request.headers.get("x-csrf-token")?.trim();

    if (
      !preCsrfCookieHash ||
      !submittedCsrf ||
      !constantTimeEqualStrings(sha256Hex(submittedCsrf), preCsrfCookieHash)
    ) {
      throw new AppError({
        code: "CSRF_INVALID",
        message: "Mã bảo vệ đăng nhập không hợp lệ. Vui lòng tải lại trang.",
        status: 403,
      });
    }

    // Distributed auth-start rate limit per IP
    const ip =
      request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
      "local";
    const pool = getPrivatePgPool();
    const rl = await pool.query(
      `SELECT * FROM private.consume_rate_limit($1, 15, 900)`,
      [`auth_start:ip:${sha256Hex(ip)}`]
    );
    if (!rl.rows[0]?.allowed) {
      throw new AppError({
        code: "RATE_LIMITED",
        message: "Quá nhiều yêu cầu đăng nhập từ mạng hiện tại. Vui lòng thử lại sau.",
        status: 429,
        retryAfterSeconds: rl.rows[0]?.retry_after_seconds ?? 60,
      });
    }

    const { parsed } = await readBoundedJsonBody<{ return_path?: string }>(
      request,
      4096
    );
    const adapter = getServerAuthProviderRegistry().getEnabledOrThrow("google");
    const started = await adapter.start({
      intent: "sign_in",
      returnPath: parsed?.return_path ?? "/spaces",
      requestOrigin,
    });

    const response = NextResponse.json(
      {
        data: { authorize_url: started.authorizeUrl },
        request_id: requestId,
      },
      {
        status: 200,
        headers: { "Cache-Control": "private, no-store" },
      }
    );

    response.cookies.set(names.oauthNonce, started.browserNonce, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 600,
    });

    return response;
  } catch (err) {
    return jsonError(err, requestId);
  }
}
