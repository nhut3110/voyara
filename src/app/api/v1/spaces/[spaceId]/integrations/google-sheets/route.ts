import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import {
  disconnectOwnerGoogleSheets,
  getOwnerGoogleSheetsStatus,
} from "@/server/integrations/google-sheets/service";
import { jsonError, jsonSuccess } from "@/server/http/api-response";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request);
    const { spaceId } = await context.params;
    const status = await getOwnerGoogleSheetsStatus({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    return jsonSuccess(status);
  } catch (err) {
    return jsonError(err);
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });
    const { spaceId } = await context.params;
    const result = await disconnectOwnerGoogleSheets({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    return jsonSuccess(result);
  } catch (err) {
    return jsonError(err);
  }
}
