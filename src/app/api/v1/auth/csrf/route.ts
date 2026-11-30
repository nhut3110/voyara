import { NextResponse, type NextRequest } from "next/server";
import {
  generateRandomBase64UrlToken,
  sha256Hex,
} from "@/server/security/crypto";
import { getCookieNames, isRequestSecure } from "@/server/auth/session";
import { createRequestId } from "@/server/http/api-response";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const requestOrigin = new URL(request.url).origin;
  const secure = isRequestSecure(requestOrigin);
  const names = getCookieNames(secure);

  const preCsrfToken = generateRandomBase64UrlToken(32);
  const preCsrfHash = sha256Hex(preCsrfToken);

  const res = NextResponse.json(
    {
      data: { csrf_token: preCsrfToken },
      request_id: createRequestId(),
    },
    {
      status: 200,
      headers: { "Cache-Control": "private, no-store" },
    }
  );

  res.cookies.set(names.preAuthCsrf, preCsrfHash, {
    httpOnly: true,
    secure,
    sameSite: "lax",
    path: "/",
    maxAge: 900,
  });

  return res;
}
