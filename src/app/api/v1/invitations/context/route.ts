import { NextResponse, type NextRequest } from "next/server";
import { getCookieNames, isRequestSecure } from "@/server/auth/session";
import { storePreAuthInviteContext } from "@/server/collaboration/service";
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
    const { parsed } = await readBoundedJsonBody<{ token?: string }>(
      request,
      4096
    );
    const token = parsed?.token?.trim();
    if (!token || token.length < 16 || token.length > 200) {
      throw new AppError({
        code: "INVITATION_INVALID",
        message: "Mã lời mời không hợp lệ.",
        status: 422,
      });
    }

    const { rawHandle } = await storePreAuthInviteContext(token);
    const requestOrigin = new URL(request.url).origin;
    const secure = isRequestSecure(requestOrigin);
    const names = getCookieNames(secure);

    const res = NextResponse.json(
      { data: { stored: true }, request_id: requestId },
      { status: 200, headers: { "Cache-Control": "private, no-store" } }
    );
    res.cookies.set(names.inviteContext, rawHandle, {
      httpOnly: true,
      secure,
      sameSite: "lax",
      path: "/",
      maxAge: 900, // 15 minutes
    });
    return res;
  } catch (err) {
    return jsonError(err, requestId);
  }
}
