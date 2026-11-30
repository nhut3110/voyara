import type { NextRequest } from "next/server";
import { requireAuthenticatedSession } from "@/server/auth/session";
import { issueOwnerGoogleSheetsPickerToken } from "@/server/integrations/google-sheets/service";
import { jsonError, jsonSuccess } from "@/server/http/api-response";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ spaceId: string }> }
) {
  try {
    const session = await requireAuthenticatedSession(request, {
      requireCsrf: true,
      requireRecentReauth: true,
    });
    const { spaceId } = await context.params;
    const token = await issueOwnerGoogleSheetsPickerToken({
      accessToken: session.accessToken,
      userId: session.userId,
      spaceId,
    });
    return jsonSuccess(token);
  } catch (err) {
    return jsonError(err);
  }
}
