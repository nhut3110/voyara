import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { unenrollTotpFactor } from "@/server/auth/mfa";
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
      requireRecentReauth: true,
    });
    const { parsed } = await readBoundedJsonBody<{ factor_id: string }>(
      request,
      4096
    );
    await unenrollTotpFactor({ session, factorId: parsed.factor_id });
    return jsonSuccess({ unenrolled: true }, { requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
