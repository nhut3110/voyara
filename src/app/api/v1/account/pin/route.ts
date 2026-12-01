import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { getConfirmationPinStatus, setConfirmationPin } from "@/server/auth/confirmation-pin";
import { createRequestId, jsonError, jsonSuccess, readBoundedJsonBody } from "@/server/http/api-response";
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export async function GET(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request);
    return jsonSuccess(await getConfirmationPinStatus(session.userId), { requestId });
  } catch (error) { return jsonError(error, requestId); }
}
export async function PUT(request: NextRequest) {
  const requestId = createRequestId();
  try {
    const session = await requireAuthenticatedSession(request, { requireCsrf: true });
    const { parsed } = await readBoundedJsonBody<{ pin?: unknown }>(request, 1024);
    await setConfirmationPin(session, parsed?.pin);
    return jsonSuccess({ configured: true }, { requestId });
  } catch (error) { return jsonError(error, requestId); }
}
