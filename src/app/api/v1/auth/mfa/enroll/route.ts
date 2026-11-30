import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { enrollTotpFactor } from "@/server/auth/mfa";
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
      allowRecoveryScoped: true,
    });
    const { parsed } = await readBoundedJsonBody<{ friendly_name?: string }>(
      request,
      4096
    );
    const factor = await enrollTotpFactor(
      session,
      parsed?.friendly_name || "Voyara Authenticator"
    );
    return jsonSuccess(factor, { status: 201, requestId });
  } catch (err) {
    return jsonError(err, requestId);
  }
}
